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
import { CATEGORIES, DEFAULT_WALLET_PACKAGES, DEFAULT_WORLD, STOCK_ASSETS, type SceneData, type SceneObject } from '@bloxer/shared';

function thumb(title: string, c1: string, c2: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient></defs><rect width="640" height="360" fill="url(#g)"/><circle cx="500" cy="90" r="120" fill="white" opacity="0.12"/><circle cx="120" cy="300" r="90" fill="white" opacity="0.08"/><text x="32" y="310" fill="white" font-family="sans-serif" font-size="36" font-weight="700">${title.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</text></svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
}

const baseObj = (id: string, name: string, kind: SceneObject['kind'], x: number, y: number, z: number, sx: number, sy: number, sz: number, color: string, extra: Partial<SceneObject> = {}): SceneObject => ({
  id,
  name,
  kind,
  position: { x, y, z },
  rotation: { x: 0, y: 0, z: 0 },
  scale: { x: sx, y: sy, z: sz },
  color,
  material: 'plastic',
  transparency: 0,
  visible: true,
  physics: 'static',
  collidable: true,
  ...extra,
});

function obbyScene(): SceneData {
  const assets = STOCK_ASSETS;
  const tree = assets.find((a) => a.id === 'tree-pine')!;
  const coinAsset = assets.find((a) => a.id === 'coin')!;
  const objects: SceneObject[] = [
    baseObj('ground', 'Baseplate', 'box', 0, -0.5, 0, 70, 1, 70, '#243049', { material: 'concrete', tag: 'ground' }),
    baseObj('spawn', 'Spawn', 'spawn', 0, 0.2, 8, 3, 0.3, 3, '#22d3ee', { material: 'neon', physics: 'none', tag: 'spawn' }),
  ];
  for (let i = 0; i < 7; i++) {
    objects.push(
      baseObj(`plat-${i}`, `Platform ${i + 1}`, 'box', (i % 2 === 0 ? 1 : -1) * (3 + i * 2.2), 1.2 + i * 1.8, 2 - i * 4, 4, 0.6, 4, i % 2 ? '#7c5cff' : '#f472b6', { material: 'plastic' }),
    );
    objects.push(
      baseObj(`coin-${i}`, 'Coin', 'collectible', (i % 2 === 0 ? 1 : -1) * (3 + i * 2.2), 2.4 + i * 1.8, 2 - i * 4, 0.7, 0.7, 0.2, '#ffd166', { material: 'metal', physics: 'none', collidable: false, tag: 'coin', points: 10, assetId: coinAsset.id }),
    );
  }
  objects.push(
    baseObj('finish', 'Finish Pad', 'checkpoint', 0, 1, -28, 6, 0.4, 6, '#22d3ee', { material: 'neon', tag: 'checkpoint', physics: 'static' }),
    baseObj('tree-1', 'Pine Tree', 'model', 16, 0, -8, 1, 1, 1, '#ffffff', { assetId: tree.id, physics: 'static' }),
    baseObj('tree-2', 'Pine Tree', 'model', -16, 0, -12, 1, 1, 1, '#ffffff', { assetId: tree.id, physics: 'static' }),
  );
  return {
    version: 1,
    objects,
    spawn: { position: { x: 0, y: 1.4, z: 8 }, rotationY: 0 },
    world: { ...DEFAULT_WORLD, skyColor: '#101a33', fogColor: '#101a33', gravity: 26, jumpVelocity: 10, roundSeconds: 180, maxPlayers: 16 },
    rules: [
      { id: 'r-coin', name: 'Coin score', enabled: true, trigger: { type: 'collect' }, actions: [{ type: 'add_score', value: 10 }, { type: 'play_sound', value: 'coin' }] },
      { id: 'r-finish', name: 'Finish', enabled: true, trigger: { type: 'checkpoint', objectId: 'finish' }, actions: [{ type: 'show_message', value: 'You reached the top!' }, { type: 'give_coins', value: 25 }] },
    ],
    scripts: [],
  };
}

function cityScene(): SceneData {
  const objects: SceneObject[] = [
    baseObj('ground', 'City Floor', 'box', 0, -0.5, 0, 100, 1, 100, '#30343d', { material: 'concrete' }),
    baseObj('spawn', 'Spawn', 'spawn', 0, 0.2, 0, 3, 0.3, 3, '#22d3ee', { material: 'neon', physics: 'none', tag: 'spawn' }),
  ];
  const tower = STOCK_ASSETS.find((a) => a.id === 'building-tower')!;
  const car = STOCK_ASSETS.find((a) => a.id === 'car-basic')!;
  const lamp = STOCK_ASSETS.find((a) => a.id === 'lamp')!;
  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * Math.PI * 2;
    objects.push(baseObj(`tower-${i}`, 'City Tower', 'model', Math.cos(angle) * 26, 0, Math.sin(angle) * 26, 1, 1, 1, '#ffffff', { assetId: tower.id }));
    objects.push(baseObj(`lamp-${i}`, 'Street Lamp', 'model', Math.cos(angle) * 14, 0, Math.sin(angle) * 14, 1, 1, 1, '#ffffff', { assetId: lamp.id, collidable: false }));
  }
  for (let i = 0; i < 4; i++) {
    objects.push(baseObj(`car-${i}`, 'Car', 'model', -12 + i * 8, 0, 8, 1, 1, 1, '#ffffff', { assetId: car.id, rotation: { x: 0, y: i % 2 ? 0 : Math.PI, z: 0 } }));
  }
  return {
    version: 1,
    objects,
    spawn: { position: { x: 0, y: 1.4, z: 0 }, rotationY: 0 },
    world: { ...DEFAULT_WORLD, skyColor: '#151126', fogColor: '#151126', sunPosition: { x: 20, y: 30, z: -20 }, maxPlayers: 24 },
    rules: [],
    scripts: [],
  };
}

function cafeScene(): SceneData {
  const objects: SceneObject[] = [
    baseObj('floor', 'Cafe Floor', 'box', 0, -0.25, 0, 26, 0.5, 26, '#6f4a32', { material: 'wood' }),
    baseObj('spawn', 'Spawn', 'spawn', 0, 0.2, 6, 2.5, 0.25, 2.5, '#f472b6', { material: 'neon', physics: 'none', tag: 'spawn' }),
    baseObj('wall-n', 'Wall', 'box', 0, 2, -13, 26, 4, 0.5, '#e8d5b7', { material: 'concrete' }),
    baseObj('wall-s', 'Wall', 'box', 0, 2, 13, 26, 4, 0.5, '#e8d5b7', { material: 'concrete' }),
    baseObj('wall-e', 'Wall', 'box', 13, 2, 0, 0.5, 4, 26, '#e8d5b7', { material: 'concrete' }),
    baseObj('wall-w', 'Wall', 'box', -13, 2, 0, 0.5, 4, 26, '#e8d5b7', { material: 'concrete' }),
  ];
  const table = STOCK_ASSETS.find((a) => a.id === 'table')!;
  const chair = STOCK_ASSETS.find((a) => a.id === 'chair')!;
  const npc = STOCK_ASSETS.find((a) => a.id === 'npc-vendor')!;
  for (let i = 0; i < 4; i++) {
    objects.push(baseObj(`table-${i}`, 'Table', 'model', -6 + i * 4, 0, -2, 1, 1, 1, '#ffffff', { assetId: table.id }));
    objects.push(baseObj(`chair-${i}a`, 'Chair', 'model', -6 + i * 4, 0, -4, 1, 1, 1, '#ffffff', { assetId: chair.id }));
    objects.push(baseObj(`chair-${i}b`, 'Chair', 'model', -6 + i * 4, 0, 0, 1, 1, 1, '#ffffff', { assetId: chair.id, rotation: { x: 0, y: Math.PI, z: 0 } }));
  }
  objects.push(baseObj('vendor', 'Vendor', 'npc', 0, 0, 8, 1, 1, 1, '#ffffff', { assetId: npc.id, tag: 'npc', collidable: false }));
  return { version: 1, objects, spawn: { position: { x: 0, y: 1.2, z: 6 }, rotationY: 0 }, world: { ...DEFAULT_WORLD, skyColor: '#1a1224', fogColor: '#1a1224', maxPlayers: 12, ambientLight: 0.8 }, rules: [], scripts: [] };
}

const demoGames = [
  {
    title: 'Skyline Obby',
    slug: 'skyline-obby',
    description: 'Leap across floating neon platforms, grab coins and reach the sky beacon. A fast-paced obby built with the Bloxer studio.',
    category: 'Obby',
    players: 16,
    scene: obbyScene,
    thumb: thumb('Skyline Obby', '#1b1440', '#7c5cff'),
    visits: 18420,
  },
  {
    title: 'Neon Drift City',
    slug: 'neon-drift-city',
    description: 'Cruise a neon city block, meet other players and invent your own roleplay stories. Private servers supported.',
    category: 'Roleplay',
    players: 24,
    scene: cityScene,
    thumb: thumb('Neon Drift City', '#0a1f2e', '#22d3ee'),
    visits: 27310,
  },
  {
    title: 'Cozy Corner Cafe',
    slug: 'cozy-corner-cafe',
    description: 'Run a little cafe with friends. Take orders, chat with the vendor NPC and decorate your corner.',
    category: 'Simulation',
    players: 12,
    scene: cafeScene,
    thumb: thumb('Cozy Corner Cafe', '#241427', '#f472b6'),
    visits: 9130,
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
          color: ['#7c5cff', '#22d3ee', '#f472b6', '#f59e0b', '#34d399'][i % 5],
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
    const scene = demo.scene();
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
