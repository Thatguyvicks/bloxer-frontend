import { KENNEY_ASSETS, resolveKenneyAsset, type SceneData, type SceneObject } from '@bloxer/shared';
import { assetUrl } from '../lib/session';
import { objectPosition2D } from './physics';

const imageCache = new Map<string, HTMLImageElement>();

function spriteImage(path?: string): HTMLImageElement | undefined {
  if (!path || typeof Image === 'undefined') return undefined;
  const src = assetUrl(path);
  let image = imageCache.get(src);
  if (!image) {
    image = new Image();
    image.crossOrigin = 'anonymous';
    image.src = src;
    imageCache.set(src, image);
  }
  return image.complete && image.naturalWidth > 0 ? image : undefined;
}

export interface Camera2D { x: number; y: number; zoom: number }

export function renderScene2D(
  ctx: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
  scene: SceneData,
  camera: Camera2D,
  options: { editor?: boolean; grid?: boolean; selectedId?: string | null; player?: { x: number; y: number; color?: string }; remotes?: Array<{ x: number; y: number; color?: string; name?: string }>; time?: number } = {},
) {
  const dpr = window.devicePixelRatio || 1;
  const width = canvas.width / dpr;
  const height = canvas.height / dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = scene.world.skyColor || '#111827';
  ctx.fillRect(0, 0, width, height);
  if(scene.world.gameplayMode2d!=='topdown'){
    const horizon = height * 0.72;
    const parallax = (camera.x * camera.zoom * 0.12) % Math.max(width, 1);
    ctx.fillStyle = scene.world.fogColor || '#18233d';
    ctx.beginPath();ctx.moveTo(0,horizon);
    for(let i=0;i<=12;i++)ctx.lineTo((i/12)*width,horizon-20-Math.sin(i*1.8+camera.x*.01)*22);
    ctx.lineTo(width,height);ctx.lineTo(0,height);ctx.closePath();ctx.fill();
    ctx.fillStyle='rgba(18,25,45,.34)';
    for(let i=-1;i<8;i++){const x=i*110-parallax;const h=30+((i*37+101)%80);ctx.fillRect(x,horizon-h,62,h);}
  }

  ctx.save();
  ctx.translate(width / 2 - camera.x * camera.zoom, height / 2 + camera.y * camera.zoom);
  ctx.scale(camera.zoom, -camera.zoom);
  const sceneW = scene.world.sceneWidth2d ?? 120;
  const sceneH = scene.world.sceneHeight2d ?? 68;
  if (options.editor) {
    ctx.fillStyle = 'rgba(12,16,31,.24)';
    ctx.fillRect(-sceneW / 2, -sceneH / 2, sceneW, sceneH);
    if (options.grid) {
      const step = scene.world.pixelGrid2d ?? 1;
      ctx.lineWidth = 0.5 / camera.zoom;
      ctx.strokeStyle = step <= 1 ? 'rgba(188,198,233,.08)' : 'rgba(188,198,233,.13)';
      ctx.beginPath();
      for (let x = -sceneW / 2; x <= sceneW / 2; x += step) { ctx.moveTo(x, -sceneH / 2); ctx.lineTo(x, sceneH / 2); }
      for (let y = -sceneH / 2; y <= sceneH / 2; y += step) { ctx.moveTo(-sceneW / 2, y); ctx.lineTo(sceneW / 2, y); }
      ctx.stroke();
    }
    ctx.lineWidth = 1.5 / camera.zoom;
    ctx.strokeStyle = 'rgba(124,92,255,.9)';
    ctx.strokeRect(-sceneW / 2, -sceneH / 2, sceneW, sceneH);
  }
  const objects = [...scene.objects].filter((object) => object.visible).sort((a,b) => (a.renderLayer ?? 0) - (b.renderLayer ?? 0) || (a.renderOrder ?? 0) - (b.renderOrder ?? 0) || (scene.world.gameplayMode2d === 'topdown' ? a.position.y - b.position.y : 0));
  for (const object of objects) drawObject2D(ctx, object, camera.zoom, options.selectedId === object.id, options.time ?? 0);
  for (const map of scene.tilemaps ?? []) {
    const tiles = new Map(map.tiles.map((tile) => [tile.id, tile]));
    for (const cell of map.cells) {
      const tile = tiles.get(cell.tileId); if (!tile) continue;
      const x=map.origin.x+(cell.x+.5)*map.tileSize, y=map.origin.y+(cell.y+.5)*map.tileSize;
      const image=spriteImage(tile.sprite);
      if(image){ctx.save();ctx.scale(1,-1);ctx.drawImage(image,x-map.tileSize/2,y-map.tileSize/2,map.tileSize,map.tileSize);ctx.restore();}
      else{ctx.fillStyle=tile.color;ctx.fillRect(x-map.tileSize/2,y-map.tileSize/2,map.tileSize,map.tileSize);}
      if(options.editor){ctx.strokeStyle='rgba(10,12,22,.25)';ctx.lineWidth=.04;ctx.strokeRect(x-map.tileSize/2,y-map.tileSize/2,map.tileSize,map.tileSize);}
    }
  }
  const spawn = scene.spawn.position;
  ctx.fillStyle = '#5de0ef';
  ctx.beginPath(); ctx.arc(spawn.x, spawn.y, 0.18, 0, Math.PI * 2); ctx.fill();
  if (options.player) drawActor(ctx, options.player.x, options.player.y, options.player.color ?? '#f6c85f', '', options.time ?? 0);
  for (const remote of options.remotes ?? []) drawActor(ctx, remote.x, remote.y, remote.color ?? '#77d9cf', remote.name ?? '', options.time ?? 0);
  ctx.restore();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (options.editor) {
    ctx.fillStyle = 'rgba(7,9,17,.72)';
    ctx.fillRect(10, 10, 190, 25);
    ctx.fillStyle = '#c9c8d6';
    ctx.font = '11px ui-sans-serif, system-ui';
    ctx.fillText(`2D Canvas · ${camera.zoom.toFixed(1)}× · ${scene.objects.length} objects`, 18, 27);
  }
}

export function objectAt2D(scene: SceneData, x: number, y: number): SceneObject | undefined {
  return [...scene.objects].reverse().find((object) => object.visible && Math.abs(x - object.position.x) <= Math.abs(object.scale.x || 1) / 2 && Math.abs(y - object.position.y) <= Math.abs(object.scale.y || 1) / 2);
}

function drawObject2D(ctx: CanvasRenderingContext2D, object: SceneObject, zoom: number, selected: boolean, time: number) {
  const w = Math.max(0.15, Math.abs(object.scale.x || 1));
  const h = Math.max(0.15, Math.abs(object.scale.y || 1));
  const {x,y} = objectPosition2D(object,time);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-(object.rotation.z || 0));
  ctx.scale(object.flipX ? -1 : 1, object.flipY ? -1 : 1);
  ctx.globalAlpha = Math.max(0, 1 - object.transparency);
  const animation = object.animation2d;
  const frameIndex = animation?.frames.length ? animation.loop ? Math.floor(time * animation.fps) % animation.frames.length : Math.min(animation.frames.length - 1, Math.floor(time * animation.fps)) : 0;
  // Custom sprite first, then the real Kenney preview for this object's model.
  // This keeps legacy 2D scenes from falling back to coloured rectangles.
  const kenneyPreview = resolveKenneyAsset(object).thumbnail ?? KENNEY_ASSETS.find((asset) => asset.thumbnail)?.thumbnail;
  const image = spriteImage(animation?.frames[frameIndex] ?? object.sprite ?? kenneyPreview);
  if (image) { ctx.save(); ctx.scale(1,-1); if(object.spriteSheet2d){const sheet=object.spriteSheet2d;const count=Math.min(sheet.frameCount,sheet.columns*sheet.rows);const frame=sheet.loop?Math.floor(time*sheet.fps)%count:Math.min(count-1,Math.floor(time*sheet.fps));const sx=(frame%sheet.columns)*sheet.frameWidth,sy=Math.floor(frame/sheet.columns)*sheet.frameHeight;ctx.drawImage(image,sx,sy,sheet.frameWidth,sheet.frameHeight,-w/2,-h/2,w,h);}else ctx.drawImage(image, -w / 2, -h / 2, w, h); if(object.color&&object.color!=='#ffffff'){ctx.globalCompositeOperation='source-atop';ctx.globalAlpha=.28;ctx.fillStyle=object.color;ctx.fillRect(-w/2,-h/2,w,h);} ctx.restore(); }
  else {
    ctx.fillStyle = object.color || '#d4d4d4';
    if (object.kind === 'collectible' || object.kind === 'sphere' || object.kind === 'checkpoint') {
      ctx.beginPath(); ctx.ellipse(0, 0, w / 2, h / 2, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,.38)'; ctx.lineWidth = 0.07; ctx.stroke();
    } else if (object.kind === 'cone') {
      ctx.beginPath(); ctx.moveTo(0, h / 2); ctx.lineTo(w / 2, -h / 2); ctx.lineTo(-w / 2, -h / 2); ctx.closePath(); ctx.fill();
    } else {
      ctx.fillRect(-w / 2, -h / 2, w, h);
      if (['box','model','npc'].includes(object.kind)) {
        ctx.fillStyle = 'rgba(255,255,255,.14)';
        ctx.fillRect(-w / 2, h / 4, w, h / 4);
      }
    }
  }
  ctx.restore();
  if (selected) {
    ctx.save(); ctx.strokeStyle = '#c5a7ff'; ctx.lineWidth = 1.5 / zoom; ctx.setLineDash([4 / zoom, 3 / zoom]);
    ctx.strokeRect(x - w / 2, y - h / 2, w, h); ctx.restore();
  }
}

const ACTOR_MODELS = KENNEY_ASSETS.filter((asset) => asset.type === 'character' && asset.thumbnail);

function drawActor(ctx: CanvasRenderingContext2D, x: number, y: number, color: string, name: string, time: number) {
  ctx.save();
  const actor = ACTOR_MODELS[0];
  const image = spriteImage(actor?.thumbnail);
  if (image) {
    const height = 1.9;
    const width = height * (image.naturalWidth / Math.max(1, image.naturalHeight));
    ctx.save();
    ctx.translate(x, y + height / 2);
    ctx.scale(1, -1);
    ctx.drawImage(image, -width / 2, -height / 2, width, height);
    ctx.restore();
  } else {
    const stride = Math.sin(time * 12) * .15;
    ctx.strokeStyle = color; ctx.lineWidth = .22; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x - .16, y + .3); ctx.lineTo(x - .18 + stride, y + .02); ctx.moveTo(x + .16, y + .3); ctx.lineTo(x + .18 - stride, y + .02); ctx.stroke();
    ctx.fillStyle = color; ctx.beginPath(); ctx.roundRect(x - 0.38, y + .25, 0.76, 1.1, 0.16); ctx.fill();
    ctx.fillStyle = '#f3c9a4'; ctx.beginPath(); ctx.arc(x, y + 1.56, 0.3, 0, Math.PI * 2); ctx.fill();
  }
  if (name) { ctx.scale(1, -1); ctx.fillStyle = '#fff'; ctx.font = '0.34px system-ui'; ctx.textAlign = 'center'; ctx.fillText(name, x, -y - 2.05); }
  ctx.restore();
}
