import { useEffect, useRef } from 'react';
import { Grid2X2, Minus, Plus, Scan } from 'lucide-react';
import { renderScene2D, objectAt2D, type Camera2D } from '../engine2d/render';
import { createBody2D, stepBody2D } from '../engine2d/physics';
import { useEditorStore } from './store';
import { setCanvasCapture, setDropProjector } from './capture';

export function Canvas2DViewport({ preview = false }: { preview?: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const camera = useRef<Camera2D>({ x: 0, y: 1, zoom: 28 });
  const scene = useEditorStore((state) => state.scene);
  const grid = useEditorStore((state) => state.grid);
  const snap = useEditorStore((state) => state.snap);
  const selectedId = useEditorStore((state) => state.selectedId);
  const select = useEditorStore((state) => state.select);
  const setGrid = useEditorStore((state) => state.setGrid);
  const setSnap = useEditorStore((state) => state.setSnap);
  const sceneRef = useRef(scene);
  const selectedRef = useRef(selectedId);
  const previewBody = useRef(createBody2D(scene.spawn.position.x, scene.spawn.position.y));
  const keys = useRef<Record<string, boolean>>({});
  sceneRef.current = scene;
  selectedRef.current = selectedId;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let frame = 0;
    let alive = true;
    const ctx = canvas.getContext('2d');
    const resize = () => {
      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      canvas.width = Math.max(1, Math.round(rect.width * dpr));
      canvas.height = Math.max(1, Math.round(rect.height * dpr));
    };
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    resize();
    let last = performance.now();
    const paint = (now: number) => {
      if (!alive) return;
      const dt=Math.min(1/30,(now-last)/1000);last=now;
      if(preview){const jump=Boolean(keys.current.Space);stepBody2D(sceneRef.current,previewBody.current,{x:Number(keys.current.KeyD||keys.current.ArrowRight)-Number(keys.current.KeyA||keys.current.ArrowLeft),y:Number(keys.current.KeyW||keys.current.ArrowUp)-Number(keys.current.KeyS||keys.current.ArrowDown),jump},dt);camera.current.x=previewBody.current.x;camera.current.y=previewBody.current.y+4;}
      if (ctx) renderScene2D(ctx, canvas, sceneRef.current, camera.current, { editor: !preview, grid, selectedId: selectedRef.current, time: now/1000, ...(preview?{player:{x:previewBody.current.x,y:previewBody.current.y}}:{}) });
      frame = requestAnimationFrame(paint);
    };
    frame = requestAnimationFrame(paint);
    setCanvasCapture(() => canvas.toDataURL('image/png'));
    const toWorld = (clientX: number, clientY: number) => {
      const rect = canvas.getBoundingClientRect();
      return { x: (clientX - rect.left - rect.width / 2) / camera.current.zoom + camera.current.x, y: -(clientY - rect.top - rect.height / 2) / camera.current.zoom + camera.current.y, z: 0 };
    };
    setDropProjector((x, y) => toWorld(x, y));
    const down=(event:KeyboardEvent)=>{if(['KeyA','KeyD','KeyW','KeyS','ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Space'].includes(event.code)){event.preventDefault();keys.current[event.code]=true;}};
    const up=(event:KeyboardEvent)=>{keys.current[event.code]=false;};
    window.addEventListener('keydown',down);window.addEventListener('keyup',up);
    return () => {
      alive = false;
      cancelAnimationFrame(frame);
      observer.disconnect();
      setCanvasCapture(null);
      setDropProjector(null);
      window.removeEventListener('keydown',down);window.removeEventListener('keyup',up);
    };
  }, [preview, grid]);

  const pointer = useRef<{ x: number; y: number; mode: 'pan' | 'move' | 'none' | 'tile'; id?: string; startX?: number; startY?: number; originalX?: number; originalY?: number } | null>(null);
  const worldAt = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: (event.clientX - rect.left - rect.width / 2) / camera.current.zoom + camera.current.x, y: -(event.clientY - rect.top - rect.height / 2) / camera.current.zoom + camera.current.y };
  };
  const paintTile=(x:number,y:number,record:boolean)=>{
    const current=useEditorStore.getState().scene;const maps=current.tilemaps??[];const map=maps[0];if(!map)return;
    const cx=Math.floor((x-map.origin.x)/map.tileSize),cy=Math.floor((y-map.origin.y)/map.tileSize);
    if(cx<0||cy<0||cx>=map.width||cy>=map.height)return;
    const index=map.cells.findIndex(cell=>cell.x===cx&&cell.y===cy);const existing=index>=0?map.cells[index]:undefined;
    const cells=map.selectedTileId==='__erase__'?(existing?map.cells.filter((_,i)=>i!==index):map.cells):existing?.tileId===map.selectedTileId?map.cells:existing?map.cells.map((cell,i)=>i===index?{...cell,tileId:map.selectedTileId}:cell):[...map.cells,{x:cx,y:cy,tileId:map.selectedTileId}];
    if(cells===map.cells)return;
    useEditorStore.getState().setScene({...current,tilemaps:maps.map(item=>item.id===map.id?{...item,cells}:item)},record);
  };
  const onPointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (preview) return;
    const world = worldAt(event);
    if(sceneRef.current.studio?.tilemapEditMode&&sceneRef.current.tilemaps?.[0]){
      paintTile(world.x,world.y,true);pointer.current={x:event.clientX,y:event.clientY,mode:'tile'};event.currentTarget.setPointerCapture(event.pointerId);return;
    }
    const target = objectAt2D(sceneRef.current, world.x, world.y);
    const isPan = event.button === 1 || event.button === 2 || event.currentTarget.dataset.space === 'true' || (event.pointerType === 'touch' && !target);
    if (isPan) pointer.current = { x: event.clientX, y: event.clientY, mode: 'pan' };
    else if (target) {
      select(target.id);
      useEditorStore.getState().updateObject(target.id, {}, true);
      pointer.current = { x: event.clientX, y: event.clientY, mode: 'move', id: target.id, startX: world.x, startY: world.y, originalX: target.position.x, originalY: target.position.y };
    } else { select(null); pointer.current = { x: event.clientX, y: event.clientY, mode: 'none' }; }
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const onPointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = pointer.current;
    if (!drag) return;
    if(drag.mode==='tile'){const world=worldAt(event);paintTile(world.x,world.y,false);}
    else if (drag.mode === 'pan') {
      camera.current.x -= (event.clientX - drag.x) / camera.current.zoom;
      camera.current.y += (event.clientY - drag.y) / camera.current.zoom;
      drag.x = event.clientX; drag.y = event.clientY;
    } else if (drag.mode === 'move' && drag.id) {
      const world = worldAt(event);
      const step = sceneRef.current.world.pixelGrid2d ?? 1;
      let x = (drag.originalX ?? 0) + world.x - (drag.startX ?? world.x);
      let y = (drag.originalY ?? 0) + world.y - (drag.startY ?? world.y);
      if (snap) { x = Math.round(x / step) * step; y = Math.round(y / step) * step; }
      useEditorStore.getState().updateObject(drag.id, { position: { ...useEditorStore.getState().scene.objects.find((o) => o.id === drag.id)!.position, x, y, z: 0 } }, false);
    }
  };
  const onPointerUp = (event: React.PointerEvent<HTMLCanvasElement>) => {
    pointer.current = null;
    event.currentTarget.releasePointerCapture(event.pointerId);
  };
  const onWheel = (event: React.WheelEvent<HTMLCanvasElement>) => {
    event.preventDefault();
    camera.current.zoom = Math.max(8, Math.min(100, camera.current.zoom * (event.deltaY < 0 ? 1.1 : 0.9)));
  };
  const onDrop = (event: React.DragEvent<HTMLCanvasElement>) => {
    event.preventDefault();
    event.stopPropagation();
    const assetId = event.dataTransfer.getData('application/x-bloxer-asset');
    if (!assetId) return;
    const rect=event.currentTarget.getBoundingClientRect();
    const point={x:(event.clientX-rect.left-rect.width/2)/camera.current.zoom+camera.current.x,y:-(event.clientY-rect.top-rect.height/2)/camera.current.zoom+camera.current.y};
    const id = useEditorStore.getState().addStockAsset(assetId, { x: point.x, y: point.y, z: 0 });
    if (id) useEditorStore.getState().updateObject(id, { position: { x: point.x, y: point.y, z: 0 } });
    else {
      const sprite=event.dataTransfer.getData('application/x-bloxer-sprite-url');
      if(sprite) useEditorStore.getState().addObject({name:assetId,kind:'box',assetId,sprite,position:{x:point.x,y:point.y,z:0},scale:{x:4,y:4,z:1},color:'#ffffff',material:'plastic',body2d:{bodyType:'static',collider:'box',gravityScale:0,friction:.5,restitution:0,layer:0,mask:2147483647}});
    }
  };
  const resetCamera = () => { camera.current = { x: 0, y: 0, zoom: 28 }; };
  return <div className="relative h-full min-h-[280px] w-full overflow-hidden bg-[#0c1020] touch-none">
    <canvas ref={canvasRef} onContextMenu={(e) => e.preventDefault()} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onWheel={onWheel} onDragOver={(e) => e.preventDefault()} onDrop={onDrop} className={`absolute inset-0 h-full w-full ${preview ? 'cursor-crosshair' : 'cursor-default'}`} aria-label="2D game scene canvas" />
    {!preview && <div className="absolute bottom-3 right-3 flex items-center gap-1 rounded-xl border border-white/10 bg-ink-950/90 p-1 shadow-lg">
      <button onClick={() => setGrid(!grid)} title="Toggle pixel grid" className={`rounded-lg p-2 ${grid ? 'bg-accent/20 text-accent-100' : 'text-white/55'}`}><Grid2X2 className="h-4 w-4"/></button>
      <button onClick={() => setSnap(!snap)} title="Toggle snap to grid" className={`rounded-lg px-2 py-2 text-[10px] ${snap ? 'bg-accent/20 text-accent-100' : 'text-white/55'}`}>Snap</button>
      <button onClick={() => { camera.current.zoom = Math.min(100, camera.current.zoom * 1.15); }} aria-label="Zoom in" className="rounded-lg p-2 text-white/60"><Plus className="h-4 w-4"/></button>
      <button onClick={() => { camera.current.zoom = Math.max(8, camera.current.zoom / 1.15); }} aria-label="Zoom out" className="rounded-lg p-2 text-white/60"><Minus className="h-4 w-4"/></button>
      <button onClick={resetCamera} aria-label="Reset canvas view" className="rounded-lg p-2 text-white/60"><Scan className="h-4 w-4"/></button>
    </div>}
  </div>;
}
