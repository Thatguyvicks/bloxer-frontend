import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Grid, OrbitControls, TransformControls } from '@react-three/drei';
import * as THREE from 'three';
import type { SceneData, SceneObject } from '@bloxer/shared';
import { KENNEY_ASSETS, resolveKenneyAsset, sceneObjectHalfExtents } from '@bloxer/shared';
import { useEditorStore, type EditorTool } from './store';
import { setCanvasCapture, setDropProjector } from './capture';
import { Canvas2DViewport } from './Canvas2DViewport';
import { WorldAtmosphere } from '../player/Atmosphere';
import { getGraphicsProfile } from '../lib/graphics';
import { KenneyModel } from '../assets/KenneyModel';
import { useControlStore } from '../store/controls';

/**
 * Every scene object is backed by a bundled Kenney model. Legacy scenes may
 * still contain primitive kinds or stale stock asset ids, so resolve a real
 * asset here instead of drawing a box/sphere placeholder.
 */
function SpecialObject({ object }: { object: SceneObject }) {
  const asset = resolveKenneyAsset(object);
  if (object.kind === 'light') {
    return (
      <group>
        <KenneyModel assetId={asset.id} />
        <pointLight color={object.color} intensity={object.intensity ?? 12} distance={20} />
      </group>
    );
  }
  return <KenneyModel assetId={asset.id} />;
}

function SceneObjectNode({
  object,
  selected,
  onSelect,
  interactive,
}: {
  object: SceneObject;
  selected: boolean;
  onSelect: (id: string) => void;
  interactive: boolean;
}) {
  const [node, setNode] = useState<THREE.Group | null>(null);
  const updateObject = useEditorStore((state) => state.updateObject);
  const tool = useEditorStore((state) => state.tool);
  const snap = useEditorStore((state) => state.snap);

  if (!object.visible) return null;

  const applyTransform = () => {
    if (!node) return;
    updateObject(
      object.id,
      {
        position: { x: round(node.position.x), y: round(node.position.y), z: round(node.position.z) },
        rotation: { x: round(node.rotation.x), y: round(node.rotation.y), z: round(node.rotation.z) },
        scale: { x: round(node.scale.x), y: round(node.scale.y), z: round(node.scale.z) },
      },
      false,
    );
  };

  return (
    <>
      <group
        ref={setNode}
        position={[object.position.x, object.position.y, object.position.z]}
        rotation={[object.rotation.x, object.rotation.y, object.rotation.z]}
        scale={[object.scale.x, object.scale.y, object.scale.z]}
        onClick={(event) => {
          if (!interactive) return;
          event.stopPropagation();
          onSelect(object.id);
        }}
      >
        <Suspense fallback={null}><SpecialObject object={object} /></Suspense>
        {selected && interactive && (
          <mesh position={[0, 0, 0]} visible={false}>
            <boxGeometry args={[1.2, 1.2, 1.2]} />
            <meshBasicMaterial color="#ffffff" wireframe />
          </mesh>
        )}
      </group>
      {selected && node && interactive && (
        <TransformControls
          object={node}
          mode={tool === 'select' ? 'translate' : tool}
          enabled={tool !== 'select' && !object.locked}
          translationSnap={snap ? 0.5 : null}
          rotationSnap={snap ? Math.PI / 12 : null}
          scaleSnap={snap ? 0.25 : null}
          size={0.85}
          onMouseDown={() => updateObject(object.id, {}, true)}
          onObjectChange={applyTransform}
          onMouseUp={applyTransform}
        />
      )}
    </>
  );
}

const round = (value: number) => Math.round(value * 1000) / 1000;

function CaptureBridge() {
  const gl = useThree((state) => state.gl);
  const camera = useThree((state) => state.camera);
  useEffect(() => {
    setCanvasCapture(() => gl.domElement.toDataURL('image/png'));
    setDropProjector((clientX, clientY) => {
      const rect = gl.domElement.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((clientX - rect.left) / rect.width) * 2 - 1,
        -((clientY - rect.top) / rect.height) * 2 + 1,
      );
      const raycaster = new THREE.Raycaster();
      raycaster.setFromCamera(ndc, camera);
      const target = new THREE.Vector3();
      const hit = raycaster.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), target);
      if (!hit) return null;
      return {
        x: Math.round(target.x * 4) / 4,
        y: 1.5,
        z: Math.round(target.z * 4) / 4,
      };
    });
    return () => {
      setCanvasCapture(null);
      setDropProjector(null);
    };
  }, [gl, camera]);
  return null;
}

function WorldLights({ scene }: { scene: SceneData }) {
  const { quality } = getGraphicsProfile();
  return <WorldAtmosphere world={scene.world} quality={quality} />;
}

function EditorScene({ preview = false }: { preview?: boolean }) {
  const scene = useEditorStore((state) => state.scene);
  const grid = useEditorStore((state) => state.grid);
  const selectedId = useEditorStore((state) => state.selectedId);
  const select = useEditorStore((state) => state.select);

  return (
    <>
      <color attach="background" args={[scene.world.skyColor]} />
      <fog attach="fog" args={[scene.world.fogColor, scene.world.fogNear, scene.world.fogFar]} />
      <WorldLights scene={scene} />
      <Grid
        visible={grid && !preview}
        args={[120, 120]}
        cellSize={1}
        cellThickness={0.6}
        cellColor="#2a2a40"
        sectionSize={5}
        sectionThickness={1}
        sectionColor="#4a4a70"
        fadeDistance={80}
        fadeStrength={1.5}
        infiniteGrid
        position={[0, 0.01, 0]}
      />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]} receiveShadow>
        <planeGeometry args={[400, 400]} />
        <meshStandardMaterial color="#0a0a0a" roughness={1} metalness={0} />
      </mesh>
      {scene.objects.map((object) => (
        <SceneObjectNode key={object.id} object={object} selected={selectedId === object.id} onSelect={select} interactive={!preview} />
      ))}
      <mesh position={[scene.spawn.position.x, scene.spawn.position.y + 1.4, scene.spawn.position.z]} visible={false}>
        <boxGeometry args={[0.1, 0.1, 0.1]} />
      </mesh>
    </>
  );
}

function LocalPreview({ scene }: { scene: SceneData }) {
  const { camera, gl } = useThree();
  const is2D = scene.world.gameMode === '2d';
  const preferredCharacter = useControlStore((state) => state.characterId);
  const characterId = useMemo(() => {
    const models = KENNEY_ASSETS.filter((asset) => asset.type === 'character');
    if (preferredCharacter && models.some((model) => model.id === preferredCharacter)) return preferredCharacter;
    return models[0]?.id ?? 'kenney:kenney-mini-characters:character-male-a';
  }, [preferredCharacter]);
  const keys = useRef<Record<string, boolean>>({});
  const velocity = useRef(new THREE.Vector3());
  const playerPosition = useRef(new THREE.Vector3(scene.spawn.position.x, scene.spawn.position.y + 0.2, scene.spawn.position.z));
  const avatar = useRef<THREE.Group>(null);
  const yaw = useRef(scene.spawn.rotationY ?? 0);
  const pitch = useRef(0);
  const grounded = useRef(false);
  const dragging = useRef(false);
  const lastX = useRef(0);
  const lastY = useRef(0);
  const clip = useRef<'idle' | 'walk' | 'run' | 'jump'>('idle');
  const [animation, setAnimation] = useState<'idle' | 'walk' | 'run' | 'jump'>('idle');

  useEffect(() => {
    camera.rotation.order = 'YXZ';
    const element = gl.domElement;
    const down = (event: KeyboardEvent) => {
      if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'ShiftLeft'].includes(event.code)) {
        event.preventDefault();
        keys.current[event.code] = true;
      }
    };
    const up = (event: KeyboardEvent) => { keys.current[event.code] = false; };
    const pointerDown = (event: PointerEvent) => {
      dragging.current = true;
      lastX.current = event.clientX;
      lastY.current = event.clientY;
      element.setPointerCapture?.(event.pointerId);
    };
    const pointerMove = (event: PointerEvent) => {
      if (!dragging.current) return;
      yaw.current -= (event.clientX - lastX.current) * 0.0034;
      pitch.current = Math.max(-0.9, Math.min(0.9, pitch.current + (event.clientY - lastY.current) * 0.0034));
      lastX.current = event.clientX;
      lastY.current = event.clientY;
    };
    const pointerUp = (event: PointerEvent) => {
      dragging.current = false;
      try { element.releasePointerCapture?.(event.pointerId); } catch { /* optional */ }
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    element.addEventListener('pointerdown', pointerDown);
    element.addEventListener('pointermove', pointerMove);
    window.addEventListener('pointerup', pointerUp);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      element.removeEventListener('pointerdown', pointerDown);
      element.removeEventListener('pointermove', pointerMove);
      window.removeEventListener('pointerup', pointerUp);
    };
  }, [camera, gl]);

  useFrame((_state, delta) => {
    const dt = Math.min(delta, 0.1);
    const bodyHeight = 1.75;
    const radius = 0.4;
    const solids = scene.objects
      .filter((object) => object.collidable && object.kind !== 'water' && object.visible)
      .map((object) => {
        const half = sceneObjectHalfExtents(object);
        return {
          id: object.id,
          minX: object.position.x - half.x, maxX: object.position.x + half.x,
          minY: object.position.y - half.y, maxY: object.position.y + half.y,
          minZ: object.position.z - half.z, maxZ: object.position.z + half.z,
        };
      });
    const overlapsColumn = (box: typeof solids[number], x: number, z: number) =>
      x + radius > box.minX && x - radius < box.maxX && z + radius > box.minZ && z - radius < box.maxZ;
    const overlapsVertical = (box: typeof solids[number], y: number) => y + bodyHeight > box.minY + 0.001 && y < box.maxY - 0.001;

    if (is2D) {
      const inputX = Number(keys.current.KeyD) - Number(keys.current.KeyA);
      const speed = keys.current.ShiftLeft ? 12 : scene.world.walkSpeed;
      velocity.current.x = THREE.MathUtils.damp(velocity.current.x, inputX * speed, grounded.current ? 16 : 5, dt);
      velocity.current.y -= scene.world.gravity * dt;
      playerPosition.current.x += velocity.current.x * dt;
      playerPosition.current.y += velocity.current.y * dt;
      playerPosition.current.z = scene.spawn.position.z;
      let floor = -Infinity;
      let landed = false;
      for (const box of solids) {
        if (overlapsColumn(box, playerPosition.current.x, playerPosition.current.z) && velocity.current.y <= 0 && playerPosition.current.y <= box.maxY + 0.02) {
          if (box.maxY > floor) { floor = box.maxY; landed = true; }
        }
      }
      if (landed) {
        playerPosition.current.y = floor;
        velocity.current.y = 0;
        grounded.current = true;
      } else grounded.current = false;
      if (keys.current.Space && grounded.current) {
        velocity.current.y = scene.world.jumpVelocity;
        grounded.current = false;
      }
      camera.position.set(playerPosition.current.x, playerPosition.current.y + 5, playerPosition.current.z + 26);
      camera.lookAt(playerPosition.current.x, playerPosition.current.y + 1, playerPosition.current.z);
    } else {
      const speed = keys.current.ShiftLeft ? 12 : scene.world.walkSpeed;
      const forward = new THREE.Vector3(-Math.sin(yaw.current), 0, -Math.cos(yaw.current));
      const right = new THREE.Vector3(Math.cos(yaw.current), 0, -Math.sin(yaw.current));
      const wish = new THREE.Vector3();
      if (keys.current.KeyW) wish.add(forward);
      if (keys.current.KeyS) wish.sub(forward);
      if (keys.current.KeyD) wish.add(right);
      if (keys.current.KeyA) wish.sub(right);
      if (wish.lengthSq() > 0) wish.normalize().multiplyScalar(speed);
      velocity.current.x = THREE.MathUtils.damp(velocity.current.x, wish.x, grounded.current ? 16 : 5, dt);
      velocity.current.z = THREE.MathUtils.damp(velocity.current.z, wish.z, grounded.current ? 16 : 5, dt);
      velocity.current.y -= scene.world.gravity * dt;

      // X then Z with step-up, then swept Y.
      playerPosition.current.x += velocity.current.x * dt;
      for (const box of solids) {
        if (!overlapsVertical(box, playerPosition.current.y) || !overlapsColumn(box, playerPosition.current.x, playerPosition.current.z)) continue;
        const stepUp = box.maxY - playerPosition.current.y;
        if (grounded.current && stepUp > 0 && stepUp <= 0.55) { playerPosition.current.y = box.maxY; continue; }
        playerPosition.current.x = velocity.current.x >= 0 ? box.minX - radius : box.maxX + radius;
        velocity.current.x = 0;
      }
      playerPosition.current.z += velocity.current.z * dt;
      for (const box of solids) {
        if (!overlapsVertical(box, playerPosition.current.y) || !overlapsColumn(box, playerPosition.current.x, playerPosition.current.z)) continue;
        const stepUp = box.maxY - playerPosition.current.y;
        if (grounded.current && stepUp > 0 && stepUp <= 0.55) { playerPosition.current.y = box.maxY; continue; }
        playerPosition.current.z = velocity.current.z >= 0 ? box.minZ - radius : box.maxZ + radius;
        velocity.current.z = 0;
      }
      const previousY = playerPosition.current.y;
      playerPosition.current.y += velocity.current.y * dt;
      grounded.current = false;
      let landedTop = -Infinity;
      for (const box of solids) {
        if (!overlapsColumn(box, playerPosition.current.x, playerPosition.current.z)) continue;
        if (velocity.current.y <= 0 && previousY >= box.maxY - 0.08 && playerPosition.current.y <= box.maxY + 0.02) {
          landedTop = Math.max(landedTop, box.maxY);
        } else if (velocity.current.y > 0 && previousY + bodyHeight <= box.minY + 0.06 && playerPosition.current.y + bodyHeight >= box.minY) {
          playerPosition.current.y = box.minY - bodyHeight;
          velocity.current.y = 0;
        }
      }
      if (landedTop > -Infinity) {
        playerPosition.current.y = landedTop;
        velocity.current.y = 0;
        grounded.current = true;
      }
      if (keys.current.Space && grounded.current) {
        velocity.current.y = scene.world.jumpVelocity;
        grounded.current = false;
      }

      // Third-person camera.
      const distance = 5.2;
      const target = new THREE.Vector3(playerPosition.current.x, playerPosition.current.y + 1.3, playerPosition.current.z);
      const offset = new THREE.Vector3(
        Math.sin(yaw.current) * Math.cos(pitch.current) * distance,
        Math.sin(pitch.current) * distance + 1.4,
        Math.cos(yaw.current) * Math.cos(pitch.current) * distance,
      );
      camera.position.lerp(target.clone().add(offset), 1 - Math.exp(-16 * dt));
      camera.lookAt(target);
    }

    if (avatar.current) {
      avatar.current.position.copy(playerPosition.current);
      avatar.current.rotation.set(0, yaw.current + Math.PI, 0);
    }
    const speedNow = Math.hypot(velocity.current.x, velocity.current.z);
    const next: typeof clip.current = !grounded.current ? 'jump' : speedNow > 0.6 ? (keys.current.ShiftLeft ? 'run' : 'walk') : 'idle';
    if (next !== clip.current) { clip.current = next; setAnimation(next); }
  });

  return (
    <group ref={avatar}>
      <Suspense fallback={null}>
        <KenneyModel assetId={characterId} animation={animation} fitHeight={1.75} />
      </Suspense>
    </group>
  );
}

export function SceneViewport({ preview = false }: { preview?: boolean }) {
  const scene = useEditorStore((state) => state.scene);
  const select = useEditorStore((state) => state.select);
  const settings = useEditorStore((state) => state.settings);
  const resolvedScene = useMemo(() => ({ ...scene, world: { ...scene.world, maxPlayers: settings.maxPlayers } }), [scene, settings.maxPlayers]);
  if (resolvedScene.world.gameMode === '2d') return <Canvas2DViewport preview={preview} />;
  return (
    <Canvas
      orthographic={false}
      shadows
      dpr={[1, 1.75]}
      gl={{ preserveDrawingBuffer: true, antialias: true }}
      camera={{ position: [12, 10, 14], fov: 55, near: 0.1, far: 500 }}
      onPointerMissed={() => !preview && select(null)}
      className="game-viewport"
    >
      <CaptureBridge />
      {preview ? <LocalPreview scene={resolvedScene} /> : <OrbitControls makeDefault target={[0, 2, 0]} maxPolarAngle={Math.PI / 2.02} minDistance={2} maxDistance={140} />}
      <EditorScene preview={preview} />
    </Canvas>
  );
}
