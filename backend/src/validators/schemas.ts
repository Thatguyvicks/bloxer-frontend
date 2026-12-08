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
        type: z.enum(['add_score', 'give_coins', 'open_door', 'teleport', 'play_sound', 'show_message', 'set_visible', 'end_round']),
        objectId: z.string().max(80).optional(),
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
});

export const googleCodeSchema = z.object({
  code: z.string().min(4).max(2000),
  redirectUri: z.string().url().optional(),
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
});

export const updateProjectSchema = z
  .object({
    title: z.string().trim().min(2).max(80),
    description: z.string().max(2000),
    thumbnail: safeUrl,
    sceneData: sceneSchema,
    settings: settingsSchema,
    autosave: z.boolean(),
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
  color: hexColor.optional().default('#7c5cff'),
  order: z.number().int().min(0).max(1000).optional().default(0),
  active: z.boolean().optional().default(true),
});

export const friendRequestSchema = z.object({ userId: objectId });
