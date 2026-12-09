import type { SceneData, SceneObject } from '@bloxer/shared';

export interface BodyState2D { x: number; y: number; vx: number; vy: number; grounded: boolean; jumps: number; time: number; jumpHeld: boolean }
export const createBody2D = (x: number, y: number): BodyState2D => ({ x, y, vx: 0, vy: 0, grounded: false, jumps: 0, time: 0, jumpHeld: false });
export interface Input2D { x: number; y: number; jump: boolean; sprint?: boolean }

export function objectPosition2D(object: SceneObject, time: number) {
  const motion = object.motion2d;
  if (!motion) return { x: object.position.x, y: object.position.y };
  const phase = time * motion.speed + motion.phase;
  const offset = Math.sin(phase) * motion.distance;
  return { x: object.position.x + (motion.axis === 'x' ? offset : 0), y: object.position.y + (motion.axis === 'y' ? offset : 0) };
}

function collides(body: BodyState2D, width: number, height: number, object: SceneObject, time: number, bottomOrigin = true): boolean {
  if (!object.visible || (!object.collidable && object.body2d?.collider === 'none')) return false;
  const p = objectPosition2D(object, time);
  const ow = Math.abs(object.scale.x || 1);
  const oh = Math.abs(object.scale.y || 1);
  const top = body.y + (bottomOrigin ? height : height/2);
  const bottom = body.y - (bottomOrigin ? 0 : height/2);
  if(object.body2d?.collider==='circle'){
    const nearestX=Math.max(body.x-width/2,Math.min(p.x,body.x+width/2));
    const nearestY=Math.max(bottom,Math.min(p.y,top));
    const radius=Math.min(ow,oh)/2;
    return (nearestX-p.x)**2+(nearestY-p.y)**2<radius**2;
  }
  if(object.body2d?.collider==='polygon'&&object.body2d.polygon?.length){
    const angle=object.rotation.z||0,cos=Math.cos(angle),sin=Math.sin(angle);
    const points=object.body2d.polygon.map(v=>({x:p.x+v.x*cos-v.y*sin,y:p.y+v.x*sin+v.y*cos}));
    const playerCorners=[{x:body.x-width/2,y:bottom},{x:body.x+width/2,y:bottom},{x:body.x-width/2,y:top},{x:body.x+width/2,y:top}];
    const axes=[{x:1,y:0},{x:0,y:1},...points.map((point,i)=>{const next=points[(i+1)%points.length];return {x:-(next.y-point.y),y:next.x-point.x};})];
    return axes.every(axis=>{const length=Math.hypot(axis.x,axis.y)||1;const nx=axis.x/length,ny=axis.y/length;const a=points.map(v=>v.x*nx+v.y*ny),b=playerCorners.map(v=>v.x*nx+v.y*ny);return Math.max(...a)>=Math.min(...b)&&Math.max(...b)>=Math.min(...a);});
  }
  return body.x + width/2 > p.x - ow/2 && body.x - width/2 < p.x + ow/2 && top > p.y - oh/2 && bottom < p.y + oh/2;
}

/** Fixed-step friendly deterministic 2D AABB movement and collision resolution. */
export function stepBody2D(scene: SceneData, body: BodyState2D, input: Input2D, delta: number): BodyState2D {
  const dt = Math.min(1/30, Math.max(0, delta));
  body.time += dt;
  const topDown = scene.world.gameplayMode2d === 'topdown';
  const speed = scene.world.walkSpeed * (input.sprint ? 1.5 : 1);
  const accel = body.grounded ? 38 : 20;
  const friction = body.grounded ? 48 : 5;
  const wishX = Math.max(-1,Math.min(1,input.x))*speed;
  body.vx += (wishX-body.vx) * Math.min(1, (Math.abs(input.x)>0.02?accel:friction)*dt/Math.max(speed,1));
  if (topDown) {
    const wishY = Math.max(-1,Math.min(1,input.y))*speed;
    body.vy += (wishY-body.vy) * Math.min(1, accel*dt/Math.max(speed,1));
  } else {
    body.vy -= scene.world.gravity * dt;
    if (input.jump && !body.jumpHeld && (body.grounded || body.jumps < 2)) {
      body.vy = scene.world.jumpVelocity;
      body.grounded = false;
      body.jumps += 1;
    }
  }
  body.jumpHeld=input.jump;
  const width=.78, height=1.45;
  const solids:SceneObject[]=[...scene.objects.filter((o)=>o.collidable && o.visible && o.body2d?.collider!=='none' && ((o.body2d?.mask??2147483647)&2)!==0)];
  for(const map of scene.tilemaps??[]){const tileTypes=new Map(map.tiles.map(tile=>[tile.id,tile]));for(const cell of map.cells){const tile=tileTypes.get(cell.tileId);if(!tile?.collidable)continue;solids.push({id:`${map.id}:${cell.x}:${cell.y}`,name:tile.name,kind:'box',position:{x:map.origin.x+(cell.x+.5)*map.tileSize,y:map.origin.y+(cell.y+.5)*map.tileSize,z:0},rotation:{x:0,y:0,z:0},scale:{x:map.tileSize,y:map.tileSize,z:1},color:tile.color,material:'plastic',transparency:0,visible:true,physics:'static',collidable:true,body2d:{bodyType:'static',collider:'box',gravityScale:0,friction:.5,restitution:0,layer:0,mask:2147483647}});}}
  body.x += body.vx*dt;
  for (const object of solids) if (collides(body,width,height,object,body.time,!topDown)) {
    const p=objectPosition2D(object,body.time), half=Math.abs(object.scale.x||1)/2;
    body.x = body.vx>0 ? p.x-half-width/2 : p.x+half+width/2;
    body.vx=0;
  }
  if (topDown) {
    body.y += body.vy*dt;
    for (const object of solids) if (collides(body,width,height,object,body.time,false)) {
      const p=objectPosition2D(object,body.time), half=Math.abs(object.scale.y||1)/2;
      body.y = body.vy>0 ? p.y-half-height/2 : p.y+half+height/2;
      body.vy=0;
    }
    body.grounded=true;
    return body;
  }
  const oldY=body.y;
  body.y += body.vy*dt;
  body.grounded=false;
  for (const object of solids) {
    const p=objectPosition2D(object,body.time), halfW=Math.abs(object.scale.x||1)/2, halfH=Math.abs(object.scale.y||1)/2;
    const overlapsX=body.x+width/2>p.x-halfW && body.x-width/2<p.x+halfW;
    const top=p.y+halfH, bottom=p.y-halfH;
    if (!overlapsX) continue;
    if (body.vy<=0 && oldY>=top-.04 && body.y<=top) { body.y=top; body.vy=0; body.grounded=true; body.jumps=0; }
    else if (body.vy>0 && oldY+height<=bottom+.04 && body.y+height>=bottom) { body.y=bottom-height; body.vy=0; }
  }
  return body;
}

export function overlapsObject2D(body: BodyState2D, object: SceneObject, width=.78, height=1.45): boolean {
  return collides(body,width,height,object,body.time);
}
