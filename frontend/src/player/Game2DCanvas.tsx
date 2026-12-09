import { useEffect, useRef } from 'react';
import type { PlayerNetState, SceneData, Vec3 } from '@bloxer/shared';
import { SOCKET_EVENTS } from '@bloxer/shared';
import type { Socket } from 'socket.io-client';
import { renderScene2D, type Camera2D } from '../engine2d/render';
import { createBody2D, overlapsObject2D, stepBody2D } from '../engine2d/physics';
import { usePlayerInput } from './input';

export function Game2DCanvas({scene,socket,selfId,players,collected,hidden,onCollect}:{scene:SceneData;socket:Socket|null;selfId:string;players:PlayerNetState[];collected:Set<string>;hidden:Set<string>;onCollect:(id:string)=>void}) {
  const canvasRef=useRef<HTMLCanvasElement>(null);
  const body=useRef(createBody2D(scene.spawn.position.x,scene.spawn.position.y));
  const camera=useRef<Camera2D>({x:0,y:0,zoom:24});
  const keys=useRef<Record<string,boolean>>({});
  const collectedRef=useRef(collected); collectedRef.current=collected;
  const hiddenRef=useRef(hidden); hiddenRef.current=hidden;
  const playersRef=useRef(players); playersRef.current=players;
  const sceneRef=useRef(scene); sceneRef.current=scene;
  const emitAt=useRef(0);
  useEffect(()=>{
    const down=(event:KeyboardEvent)=>{if(['INPUT','TEXTAREA'].includes((event.target as HTMLElement)?.tagName))return;if(['KeyA','KeyD','KeyW','KeyS','ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Space','ShiftLeft'].includes(event.code)){event.preventDefault();keys.current[event.code]=true;}};
    const up=(event:KeyboardEvent)=>{keys.current[event.code]=false;};
    const blur=()=>{keys.current={};};
    window.addEventListener('keydown',down);window.addEventListener('keyup',up);window.addEventListener('blur',blur);
    return()=>{window.removeEventListener('keydown',down);window.removeEventListener('keyup',up);window.removeEventListener('blur',blur);};
  },[]);
  useEffect(()=>{
    const canvas=canvasRef.current;if(!canvas)return;
    const ctx=canvas.getContext('2d');if(!ctx)return;
    let alive=true,raf=0,last=performance.now(),lastCollect=0,accumulator=0,jumpPending=false;
    const resize=()=>{const dpr=window.devicePixelRatio||1;const r=canvas.getBoundingClientRect();canvas.width=Math.max(1,Math.round(r.width*dpr));canvas.height=Math.max(1,Math.round(r.height*dpr));};
    const observer=new ResizeObserver(resize);observer.observe(canvas);resize();
    body.current=createBody2D(sceneRef.current.spawn.position.x,sceneRef.current.spawn.position.y);
    const tick=(now:number)=>{
      if(!alive)return;
      const dt=Math.min(.05,(now-last)/1000);last=now;accumulator=Math.min(.1,accumulator+dt);
      const input=usePlayerInput.getState();
      const moveX=input.moveX+Number(keys.current.KeyD||keys.current.ArrowRight)-Number(keys.current.KeyA||keys.current.ArrowLeft);
      const moveY=input.moveY+Number(keys.current.KeyW||keys.current.ArrowUp)-Number(keys.current.KeyS||keys.current.ArrowDown);
      jumpPending=jumpPending||input.consumeJump()||keys.current.Space;
      while(accumulator>=1/60){stepBody2D(sceneRef.current,body.current,{x:moveX,y:moveY,jump:jumpPending,sprint:input.sprint||keys.current.ShiftLeft},1/60);jumpPending=false;accumulator-=1/60;}
      const respawn=input.consumeRespawn();
      if(respawn){body.current=createBody2D(respawn.x,respawn.y);}
      if(sceneRef.current.world.gameplayMode2d!=='topdown'&&body.current.y< -40){const p=input.checkpoint??sceneRef.current.spawn.position;body.current=createBody2D(p.x,p.y);}
      const current=body.current;
      const viewWidth=canvas.clientWidth,viewHeight=canvas.clientHeight;
      camera.current.zoom=Math.max(10,Math.min(52,viewHeight/18));
      const sceneW=sceneRef.current.world.sceneWidth2d??120,sceneH=sceneRef.current.world.sceneHeight2d??68;
      const halfW=viewWidth/(2*camera.current.zoom),halfH=viewHeight/(2*camera.current.zoom);
      camera.current.x=Math.max(-sceneW/2+halfW,Math.min(sceneW/2-halfW,current.x+3));
      camera.current.y=Math.max(-sceneH/2+halfH,Math.min(sceneH/2-halfH,current.y+4));
      const remotes=playersRef.current.filter(p=>p.userId!==selfId).map(p=>({x:p.position.x,y:p.position.y,color:'#58d6cb',name:p.displayName}));
      renderScene2D(ctx,canvas,{...sceneRef.current,objects:sceneRef.current.objects.filter(o=>!hiddenRef.current.has(o.id)&&!collectedRef.current.has(o.id))},camera.current,{player:{x:current.x,y:current.y},remotes,time:current.time});
      if(socket&&now-emitAt.current>60){emitAt.current=now;socket.emit(SOCKET_EVENTS.MOVE,{position:{x:current.x,y:current.y,z:0} satisfies Vec3,rotationY:0,animation:!current.grounded?'jump':Math.abs(current.vx)>.5?'run':'idle'});}
      if(now-lastCollect>140){lastCollect=now;for(const object of sceneRef.current.objects){if(collectedRef.current.has(object.id)||hiddenRef.current.has(object.id))continue;if((object.kind==='collectible'||object.tag==='coin'||object.kind==='checkpoint'||object.tag==='checkpoint')&&overlapsObject2D(current,object)){onCollect(object.id);break;}}}
      raf=requestAnimationFrame(tick);
    };
    raf=requestAnimationFrame(tick);
    return()=>{alive=false;cancelAnimationFrame(raf);observer.disconnect();};
  },[scene.spawn.position.x,scene.spawn.position.y,socket,selfId,onCollect]);
  return <canvas ref={canvasRef} className="absolute inset-0 h-full w-full bg-[#111827]" aria-label="2D game"/>;
}
