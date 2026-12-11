import { z } from 'zod';
import { CATEGORIES, MATERIAL_COLORS } from '@bloxer/shared';

const objectId = z.string().regex(/^[a-f0-9]{24}$/i, 'Invalid id');
const username = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9_]{3,20}$/, 'Username must be 3-20 characters: letters, numbers, underscore');
const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Color must be a hex value');
const safeUrl = z
  .string()
  .max(1000)
  .refine(
    (v) =>
      v === '' ||
      /^https:\/\//i.test(v) ||
      /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//i.test(v) ||
      /^\/(api|uploads)\//.test(v) ||
      /^data:image\//.test(v),
    'URL must use https or a platform asset path',
  );

export const vec3 = z.object({
  x: z.number().finite().min(-10000).max(10000),
  y: z.number().finite().min(-10000).max(10000),
  z: z.number().finite().min(-10000).max(10000),
});

export const sceneObjectSchema = z.object({
  id: z.string().min(1).max(80),
  name: z.string().min(1).max(80),
  kind: z.enum(['box', 'sphere', 'cylinder', 'cone', 'plane', 'torus', 'spawn', 'collectible', 'door', 'light', 'water', 'terrain', 'model', 'npc', 'checkpoint']),
  assetId: z.string().max(80).optional(),
  position: vec3,
  rotation: vec3,
  scale: vec3,
  color: hexColor,
  material: z.enum(Object.keys(MATERIAL_COLORS) as [string, ...string[]]),
  transparency: z.number().min(0).max(1),
  metalness: z.number().min(0).max(1).optional(),
  roughness: z.number().min(0).max(1).optional(),
  visible: z.boolean(),
  locked: z.boolean().optional(),
  parentId: z.string().nullable().optional(),
  physics: z.enum(['static', 'dynamic', 'none']),
  collidable: z.boolean(),
  tag: z.string().max(40).optional(),
  points: z.number().min(-100000).max(100000).optional(),
  intensity: z.number().min(0).max(20).optional(),
  sprite: safeUrl.optional(),
  body2d: z.object({
    bodyType: z.enum(['static', 'dynamic', 'kinematic']),
    collider: z.enum(['box', 'circle', 'polygon', 'none']),
    gravityScale: z.number().min(-10).max(10),
    friction: z.number().min(0).max(1),
    restitution: z.number().min(0).max(1),
    layer: z.number().int().min(0).max(31),
    mask: z.number().int().min(0).max(2147483647),
    polygon: z.array(z.object({ x: z.number().finite().min(-10000).max(10000), y: z.number().finite().min(-10000).max(10000) })).max(64).optional(),
  }).optional(),
  renderLayer: z.number().int().min(-1000).max(1000).optional(),
  renderOrder: z.number().int().min(-100000).max(100000).optional(),
  flipX: z.boolean().optional(),
  flipY: z.boolean().optional(),
  animation2d: z.object({ frames: z.array(safeUrl).max(120), fps: z.number().min(0.1).max(60), loop: z.boolean(), state: z.string().max(40).optional() }).optional(),
  motion2d: z.object({ axis: z.enum(['x', 'y']), distance: z.number().min(0).max(10000), speed: z.number().min(0).max(100), phase: z.number().finite() }).optional(),
  spriteSheet2d: z.object({ frameWidth: z.number().int().min(1).max(8192), frameHeight: z.number().int().min(1).max(8192), columns: z.number().int().min(1).max(256), rows: z.number().int().min(1).max(256), frameCount: z.number().int().min(1).max(65536), fps: z.number().min(.1).max(60), loop: z.boolean() }).optional(),
  motion3d: z.object({ axis: z.enum(['x', 'y', 'z']), distance: z.number().min(0).max(500), speed: z.number().min(0).max(100), phase: z.number().finite() }).optional(),
  spin3d: z.object({ axis: z.enum(['x', 'y', 'z']), speed: z.number().min(-100).max(100) }).optional(),
  disappear3d: z.object({ period: z.number().min(0.25).max(120), phase: z.number().finite(), duty: z.number().min(0.05).max(0.95) }).optional(),
  enemy: z.object({
    speed: z.number().min(0).max(40).optional(),
    damage: z.number().min(0).max(1000).optional(),
    health: z.number().min(1).max(100000).optional(),
    aggro: z.number().min(1).max(200).optional(),
    attackRange: z.number().min(0.5).max(100).optional(),
    respawnSeconds: z.number().min(0).max(600).optional(),
    kind: z.enum(['melee', 'ranged', 'wander']).optional(),
  }).optional(),
  interact: z.object({
    type: z.enum(['resource', 'shop', 'upgrade', 'door', 'button', 'craft', 'build']),
    label: z.string().max(80).optional(),
    resource: z.string().max(40).optional(),
    amount: z.number().min(0).max(100000).optional(),
    cost: z.number().min(0).max(1000000).optional(),
    cooldown: z.number().min(0).max(3600).optional(),
    dialogue: z.string().max(500).optional(),
  }).optional(),
  finish: z.boolean().optional(),
  damage: z.number().min(0).max(100000).optional(),
  aiVehicle: z.object({ speed: z.number().min(0).max(100), radius: z.number().min(1).max(500), phase: z.number().finite(), lapDirection: z.union([z.literal(1), z.literal(-1)]).optional() }).optional(),
});

export const logicRuleSchema = z.object({
  id: z.string().min(1).max(80),
  name: z.string().max(80),
  enabled: z.boolean(),
  trigger: z.object({
    type: z.enum(['touch', 'enter_area', 'collect', 'checkpoint', 'timer', 'player_join', 'round_start']),
    objectId: z.string().max(80).optional(),
    radius: z.number().min(0).max(500).optional(),
    seconds: z.number().min(0).max(86400).optional(),
  }),
  actions: z
    .array(
      z.object({
        type: z.enum(['add_score', 'give_coins', 'open_door', 'teleport', 'play_sound', 'show_message', 'set_visible', 'emit', 'end_round']),
        objectId: z.string().max(80).optional(),
        name: z.string().max(48).optional(),
        payload: z.string().max(1200).optional(),
        value: z.union([z.number(), z.string().max(500)]).optional(),
        position: vec3.optional(),
      }),
    )
    .max(20),
});

export const sceneSchema = z.object({
  version: z.number().int().min(1),
  objects: z.array(sceneObjectSchema).max(3000),
  spawn: z.object({ position: vec3, rotationY: z.number().min(-Math.PI * 2).max(Math.PI * 2) }),
  world: z.object({
    gravity: z.number().min(0).max(200),
    jumpVelocity: z.number().min(0).max(100),
    walkSpeed: z.number().min(1).max(60),
    ambientLight: z.number().min(0).max(5),
    sunLight: z.number().min(0).max(10),
    sunPosition: vec3,
    skyColor: hexColor,
    fogColor: hexColor,
    fogNear: z.number().min(0).max(1000),
    fogFar: z.number().min(1).max(5000),
    showGrid: z.boolean(),
    mobileControls: z.boolean(),
    maxPlayers: z.number().int().min(1).max(100),
    roundSeconds: z.number().min(0).max(86400),
    gameplay: z.object({
      genre: z.enum(['obby', 'fps', 'racing', 'survival', 'simulator', 'tycoon', 'adventure', 'rpg', 'exploration', 'sandbox', 'horror']),
      objective: z.object({
        kind: z.enum(['collect', 'finish', 'kills', 'race', 'survive', 'build', 'tasks']),
        label: z.string().max(120),
        target: z.number().min(0).max(100000),
        timeLimit: z.number().min(0).max(86400).optional(),
        laps: z.number().int().min(1).max(99).optional(),
      }),
      startHealth: z.number().min(1).max(10000).optional(),
      startAmmo: z.number().min(0).max(100000).optional(),
      weapons: z.array(z.object({
        name: z.string().max(60), damage: z.number().min(0).max(10000), fireRate: z.number().min(0.05).max(60),
        ammo: z.number().int().min(0).max(100000), auto: z.boolean(),
      })).max(8).optional(),
    }).optional(),
    weather: z.enum(['clear', 'rain', 'snow', 'storm']).optional().default('clear'),
    timeOfDay: z.number().min(0).max(24).optional().default(12),
    dayNightCycle: z.boolean().optional().default(false),
    gameMode: z.enum(['2d', '3d']).optional().default('3d'),
    gameplayMode2d: z.enum(['platformer', 'topdown']).optional().default('platformer'),
    sceneWidth2d: z.number().min(64).max(100000).optional().default(120),
    sceneHeight2d: z.number().min(36).max(100000).optional().default(68),
    pixelGrid2d: z.number().min(0.25).max(256).optional().default(1),
  }),
  rules: z.array(logicRuleSchema).max(200),
  scripts: z
    .array(
      z.object({
        id: z.string().min(1).max(80),
        name: z.string().min(1).max(60),
        code: z.string().max(20000),
        enabled: z.boolean(),
      }),
    )
    .max(25),
  studio: z.object({
    templateId: z.string().max(80).optional(),
    templateName: z.string().max(120).optional(),
    characters: z.array(z.object({
      id: z.string().max(100), catalogId: z.string().max(100), name: z.string().max(100),
      genre: z.string().max(60), style: z.string().max(60),
      appearance: z.object({ color: hexColor, accent: hexColor, scale: z.number().min(0.25).max(4), outfit: z.string().max(100) }),
      animations: z.array(z.string().max(60)).max(30), abilities: z.array(z.string().max(100)).max(50),
      stats: z.record(z.string().max(60), z.number().finite().min(0).max(100000)),
      progression: z.array(z.object({ level: z.number().int().min(1).max(1000), xp: z.number().int().min(0).max(100000000), upgrades: z.record(z.string().max(60), z.number().int().min(0).max(1000)) })).max(100),
    })).max(100),
    assetFavorites: z.array(z.string().max(100)).max(1000),
    tilemapEditMode: z.boolean().optional(),
  }).optional(),
  tilemaps: z.array(z.object({
    id: z.string().min(1).max(80), name: z.string().max(100), origin: z.object({ x: z.number().finite(), y: z.number().finite() }),
    width: z.number().int().min(1).max(512), height: z.number().int().min(1).max(512), tileSize: z.number().min(.25).max(256), selectedTileId: z.string().max(80),
    tiles: z.array(z.object({ id: z.string().max(80), name: z.string().max(80), color: hexColor, sprite: safeUrl.optional(), collidable: z.boolean() })).max(64),
    cells: z.array(z.object({ x: z.number().int().min(0).max(511), y: z.number().int().min(0).max(511), tileId: z.string().max(80) })).max(50000),
  })).max(16).optional(),
});

export const settingsSchema = z.object({
  thumbnail: safeUrl.optional(),
  category: z.enum(CATEGORIES),
  maxPlayers: z.number().int().min(1).max(100),
  visibility: z.enum(['public', 'private', 'friends']),
  ageRating: z.enum(['all', '13+', '18+']),
  contentDeclarations: z.array(z.string().max(80)).max(20),
  allowPrivateServers: z.boolean(),
  region: z.string().max(40),
});

export const googleAuthSchema = z.object({
  credential: z.string().min(20).max(5000),
  referralCode: z.string().max(40).optional(),
});

export const googleCodeSchema = z.object({
  code: z.string().min(4).max(2000),
  redirectUri: z.string().url().optional(),
  referralCode: z.string().max(40).optional(),
});

export const exchangeSchema = z.object({ code: z.string().min(10).max(500) });

export const updateProfileSchema = z
  .object({
    username,
    displayName: z.string().trim().min(2).max(40),
    bio: z.string().max(400),
    avatar: safeUrl,
  })
  .partial()
  .refine((data) => Object.keys(data).length > 0, 'Provide at least one field');

export const createProjectSchema = z.object({
  title: z.string().trim().min(2).max(80),
  description: z.string().max(2000).optional().default(''),
  sceneData: sceneSchema.optional(),
  settings: settingsSchema.optional(),
});

export const updateProjectSchema = z
  .object({
    title: z.string().trim().min(2).max(80),
    description: z.string().max(2000),
    thumbnail: safeUrl,
    sceneData: sceneSchema,
    settings: settingsSchema,
    autosave: z.boolean(),
    expectedVersion: z.number().int().min(1).optional(),
  })
  .partial();

export const createVersionSchema = z.object({ label: z.string().max(80).optional().default('') });

export const gameFilterSchema = z.object({
  q: z.string().max(120).optional(),
  category: z.string().max(60).optional(),
  creator: z.string().max(120).optional(),
  sort: z.enum(['popular', 'newest', 'rating', 'visits', 'trending', 'likes']).optional(),
  players: z.enum(['all', 'single', 'multi']).optional(),
  page: z.coerce.number().int().min(1).max(10000).optional(),
  pageSize: z.coerce.number().int().min(1).max(60).optional(),
});

export const updateGameSchema = z
  .object({
    title: z.string().trim().min(3).max(80),
    description: z.string().max(2000),
    thumbnail: safeUrl,
    category: z.enum(CATEGORIES),
    visibility: z.enum(['public', 'private', 'friends']),
    maxPlayers: z.number().int().min(1).max(100),
    ageRating: z.enum(['all', '13+', '18+']),
    contentDeclarations: z.array(z.string().max(80)).max(20),
    allowPrivateServers: z.boolean(),
    tags: z.array(z.string().max(30)).max(10),
    items: z
      .array(
        z.object({
          id: z.string().min(1).max(60),
          name: z.string().min(1).max(60),
          description: z.string().max(200),
          price: z.number().int().min(1).max(1_000_000),
          type: z.enum(['pass', 'item', 'cosmetic', 'vip', 'access']),
          image: safeUrl.optional(),
          active: z.boolean(),
          grant: z.string().max(60),
        }),
      )
      .max(50),
  })
  .partial();

export const publishSchema = z.object({
  title: z.string().trim().min(3).max(80),
  description: z.string().trim().min(10).max(2000),
  thumbnail: safeUrl,
  category: z.enum(CATEGORIES),
  maxPlayers: z.number().int().min(1).max(100),
  visibility: z.enum(['public', 'private', 'friends']),
  ageRating: z.enum(['all', '13+', '18+']),
  contentDeclarations: z.array(z.string().max(80)).max(20).default([]),
  allowPrivateServers: z.boolean().default(true),
  region: z.string().max(40).default('auto'),
  confirmedRights: z.literal(true, {
    errorMap: () => ({ message: 'You must confirm that you own the rights to the content you publish' }),
  }),
});

export const createServerSchema = z.object({
  maxPlayers: z.number().int().min(1).max(100).optional(),
  region: z.string().max(40).optional(),
  inviteCode: z.string().max(20).optional(),
});

export const reportSchema = z
  .object({
    gameId: objectId.optional(),
    reportedUserId: objectId.optional(),
    reason: z.enum(['inappropriate', 'copyright', 'scam', 'harassment', 'broken', 'other']),
    description: z.string().max(1000).default(''),
  })
  .refine((v) => v.gameId || v.reportedUserId, 'Report must target a game or a user');

export const reviewSchema = z.object({
  rating: z.number().int().min(1).max(5),
  text: z.string().max(500).optional().default(''),
});

export const purchaseItemSchema = z.object({ itemId: z.string().min(1).max(60) });

export const verifyPaymentSchema = z.object({ reference: z.string().min(6).max(100) });

export const payoutRequestSchema = z.object({
  amountNgn: z.number().int().min(1).max(10_000_000),
  method: z.enum(['paystack', 'manual']).default('paystack'),
  bankName: z.string().max(80).optional(),
  accountNumber: z.string().regex(/^\d{10}$/).optional(),
  accountName: z.string().max(80).optional(),
});

export const adminSettingsSchema = z
  .object({
    currencyName: z.string().trim().min(2).max(20),
    commissionRate: z.number().min(0).max(0.9),
    bloxNgnRate: z.number().min(0.01).max(1000),
    packages: z
      .array(
        z.object({
          id: z.string().min(1).max(40),
          name: z.string().min(1).max(40),
          currencyAmount: z.number().int().min(1).max(1_000_000),
          priceNgn: z.number().int().min(1).max(10_000_000),
          bonus: z.number().int().min(0).max(1_000_000).optional(),
          popular: z.boolean().optional(),
        }),
      )
      .min(1)
      .max(20),
    maintenanceMode: z.boolean(),
    maintenanceMessage: z.string().max(300),
    maxPlayersDefault: z.number().int().min(1).max(100),
    serverCapacity: z.number().int().min(1).max(500),
    payoutMinNgn: z.number().int().min(0).max(1_000_000),
    earningHoldDays: z.number().int().min(0).max(90),
  })
  .partial();

export const adminUserActionSchema = z.object({
  action: z.enum(['suspend', 'ban', 'restore', 'role']),
  role: z.enum(['player', 'creator', 'moderator', 'administrator']).optional(),
  reason: z.string().max(300).optional(),
});

export const categorySchema = z.object({
  name: z.string().trim().min(2).max(40),
  description: z.string().max(200).optional().default(''),
  icon: z.string().max(40).optional().default('Gamepad2'),
  color: hexColor.optional().default('#ffffff'),
  order: z.number().int().min(0).max(1000).optional().default(0),
  active: z.boolean().optional().default(true),
});

export const friendRequestSchema = z.object({ userId: objectId });
