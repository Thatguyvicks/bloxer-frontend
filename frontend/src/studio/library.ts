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

function makeKenney3dTemplate(template: StudioTemplate, scene: SceneData): { sceneData: SceneData; settings: GameSettingsData } {
  const [id] = template.id.split('-3d');
  const choices = threeDDefinitions.find(([key]) => key === template.id)?.[4] ?? ['Nature','Buildings','Props'];
  const pick = (category: string, index: number) => {
    const pool = KENNEY_ASSETS.filter((asset) => asset.category === category);
    if (!pool.length) return undefined;
    return pool[(index * 37 + template.id.length * 11) % pool.length];
  };
  const objects: SceneObject[] = [{
    id:'spawn',name:'Player Spawn',kind:'spawn',assetId:'kenney:kenney-nature-kit:sign',position:{x:0,y:0,z:0},rotation:{x:0,y:0,z:0},scale:{x:1,y:1,z:1},color:'#ffffff',material:'plastic',transparency:0,visible:true,physics:'none',collidable:false,tag:'spawn',
  },{
    id:'world-floor',name:'Walkable World',kind:'terrain',assetId:'kenney:kenney-modular-dungeon-kit-1-0:template-floor-big',position:{x:0,y:-0.2,z:0},rotation:{x:0,y:0,z:0},scale:{x:8,y:0.08,z:8},color:'#ffffff',material:'stone',transparency:0,visible:true,physics:'static',collidable:true,tag:'ground',
  }];
  let index = 0;
  const add = (category: string, count: number, region = 1) => {
    for (let i=0;i<count;i++) {
      const asset = pick(category, i + (category==='Nature'?index:0)); if (!asset) continue;
      const angle = (i / Math.max(count,1)) * Math.PI * 2 + index * .71;
      const radius = 8 + (i % 3) * 7;
      const x = Math.cos(angle) * radius * region;
      const z = Math.sin(angle) * radius * region;
      const scale = category==='Characters' ? .8 : category==='Nature' ? .7 + (i%3)*.16 : .85;
      objects.push({id:`kenney-${index++}`,name:asset.name,kind:asset.kind as SceneObject['kind'],assetId:asset.id,position:{x,y:0,z},rotation:{x:0,y:(i%4)*Math.PI/2,z:0},scale:{x:scale,y:scale,z:scale},color:'#ffffff',material:'plastic',transparency:0,visible:true,physics:'static',collidable:asset.kind==='model',tag:asset.kind==='npc'?'npc':undefined});
    }
  };
    for (const category of choices) {
      const count = category === 'Nature' ? (id === 'obby' ? 5 : 12)
        : category === 'Buildings' ? 6
          : category === 'Architecture' ? (id === 'horror' || id === 'fps' ? 14 : 4)
            : category === 'Weapons' ? (id === 'fps' ? 4 : 1)
              : category === 'Vehicles' ? (id === 'racing' ? 8 : 2)
                : category === 'Characters' ? 2
                  : category === 'Furniture' ? 4
                    : category === 'Environments' ? 6 : 8;
      add(category, count, category === 'Characters' ? .55 : category === 'Props' ? .8 : 1.15);
    }
  const rewards = KENNEY_ASSETS.filter((asset) => /coin|gem|crystal|diamond|star|chest/i.test(`${asset.name} ${asset.tags.join(' ')}`));
  for (let i=0;i<5;i++) {
    const asset = rewards[i % Math.max(rewards.length,1)] ?? KENNEY_ASSETS.find((item) => item.name === 'Rock Crystals'); if (!asset) break;
    objects.push({id:`reward-${i}`,name:'Collectible',kind:'collectible',assetId:asset.id,position:{x:-12+i*6,y:.9,z:3},rotation:{x:0,y:0,z:0},scale:{x:.55,y:.55,z:.55},color:'#ffffff',material:'plastic',transparency:0,visible:true,physics:'none',collidable:false,tag:'coin',points:10});
  }
  for (let i=0;i<3;i++) objects.push({id:`checkpoint-${i}`,name:`Checkpoint ${i+1}`,kind:'checkpoint',assetId:i%2?'kenney:kenney-fantasy-town-kit-2-0:banner-red':'kenney:kenney-fantasy-town-kit-2-0:banner-green',position:{x:-18+i*18,y:0,z:0},rotation:{x:0,y:0,z:0},scale:{x:.8,y:.8,z:.8},color:'#ffffff',material:'plastic',transparency:0,visible:true,physics:'none',collidable:false,tag:'checkpoint'});
  scene.world={...scene.world,gameMode:'3d',skyColor:id==='horror'?'#171827':id==='space'?'#10172d':'#9bc8dd',fogColor:id==='horror'?'#292638':'#aec3a6',fogNear:20,fogFar:id==='horror'?65:150,walkSpeed:id==='racing'?11:8,maxPlayers:20,roundSeconds:0};
  scene.spawn.position={x:0,y:0,z:0}; scene.objects=objects;
  scene.rules=[{id:'collect-pickups',name:'Collect rewards',enabled:true,trigger:{type:'collect'},actions:[{type:'add_score',value:10},{type:'give_coins',value:1},{type:'show_message',value:'Collected!'}]},{id:'checkpoint-reached',name:'Reach a checkpoint',enabled:true,trigger:{type:'checkpoint'},actions:[{type:'show_message',value:'Checkpoint reached'}]},{id:'round-begin',name:'Begin adventure',enabled:true,trigger:{type:'round_start'},actions:[{type:'show_message',value:`Welcome to ${template.name}`}]}];
  scene.studio={templateId:template.id,templateName:template.name,characters:[],assetFavorites:[]};
  return {sceneData:scene,settings:{...DEFAULT_GAME_SETTINGS,category:template.genre}};
}

export function makeCharacterInstance(preset: CharacterPreset) {
  return {id:`char-${preset.id}-${Date.now().toString(36)}`,catalogId:preset.id,name:preset.name,genre:preset.genre.join(', '),style:preset.style,appearance:{color:preset.color,accent:preset.accent,scale:1,outfit:'Default'},animations:[...preset.animations],abilities:[...preset.abilities],stats:{...preset.stats},progression:[{level:1,xp:0,upgrades:{}}]};
}
