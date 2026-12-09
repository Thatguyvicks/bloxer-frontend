import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Grid, OrbitControls, TransformControls } from '@react-three/drei';
import * as THREE from 'three';
import type { SceneData, SceneObject } from '@bloxer/shared';
import { KENNEY_ASSETS } from '@bloxer/shared';
import { useEditorStore, type EditorTool } from './store';
import { setCanvasCapture, setDropProjector } from './capture';
import { Canvas2DViewport } from './Canvas2DViewport';
import { WorldAtmosphere } from '../player/Atmosphere';
import { getGraphicsProfile } from '../lib/graphics';
import { KenneyModel } from '../assets/KenneyModel';

const MATERIAL_PROPS: Record<string, { metalness: number; roughness: number }> = {
  plastic: { metalness: 0.05, roughness: 0.55 },
  wood: { metalness: 0, roughness: 0.85 },
  metal: { metalness: 0.75, roughness: 0.35 },
  glass: { metalness: 0.1, roughness: 0.05 },
  stone: { metalness: 0.05, roughness: 0.95 },
  concrete: { metalness: 0.02, roughness: 0.9 },
  grass: { metalness: 0, roughness: 1 },
  fabric: { metalness: 0, roughness: 0.85 },
  neon: { metalness: 0.1, roughness: 0.2 },
};

function materialFor(object: { material: string; color: string; transparency: number; metalness?: number; roughness?: number }) {
  const preset = MATERIAL_PROPS[object.material] ?? MATERIAL_PROPS.plastic;
  return {
    color: object.color,
    metalness: object.metalness ?? preset.metalness,
    roughness: object.roughness ?? preset.roughness,
    transparent: object.transparency > 0 || object.material === 'glass',
    opacity: object.material === 'glass' ? Math.max(0.28, 1 - object.transparency) : 1 - object.transparency,
    emissive: object.material === 'neon' ? object.color : '#000000',
    emissiveIntensity: object.material === 'neon' ? 0.6 : 0,
  };
}

function PrimitiveMesh({ kind, args, material }: { kind: string; args?: number[]; material: ReturnType<typeof materialFor> }) {
  switch (kind) {
    case 'sphere':
      return (
        <mesh castShadow receiveShadow>
          <sphereGeometry args={[(args?.[0] ?? 1) / 2, 24, 16]} />
          <meshStandardMaterial {...material} />
        </mesh>
      );
    case 'cylinder':
      return (
        <mesh castShadow receiveShadow>
          <cylinderGeometry args={[(args?.[0] ?? 1) / 2, (args?.[0] ?? 1) / 2, args?.[1] ?? 1, 24]} />
          <meshStandardMaterial {...material} />
        </mesh>
      );
    case 'cone':
      return (
        <mesh castShadow receiveShadow>
          <coneGeometry args={[(args?.[0] ?? 1) / 2, args?.[1] ?? 1, 24]} />
          <meshStandardMaterial {...material} />
        </mesh>
      );
    case 'torus':
      return (
        <mesh castShadow receiveShadow>
          <torusGeometry args={[(args?.[0] ?? 1) / 2, (args?.[1] ?? 0.2) / 2, 16, 32]} />
          <meshStandardMaterial {...material} />
        </mesh>
      );
    case 'plane':
      return (
        <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <planeGeometry args={[args?.[0] ?? 1, args?.[1] ?? 1]} />
          <meshStandardMaterial {...material} side={THREE.DoubleSide} />
        </mesh>
      );
    default:
      return (
        <mesh castShadow receiveShadow>
          <boxGeometry args={[args?.[0] ?? 1, args?.[1] ?? 1, args?.[2] ?? 1]} />
          <meshStandardMaterial {...material} />
        </mesh>
      );
  }
}

function SpecialObject({ object }: { object: SceneObject }) {
  const material = materialFor(object);
  if (object.assetId && KENNEY_ASSETS.some((asset) => asset.id === object.assetId)) return <KenneyModel assetId={object.assetId} />;
  switch (object.kind) {
    case 'spawn':
      return (
        <group>
          <mesh receiveShadow position={[0, 0, 0]}>
            <cylinderGeometry args={[1.5, 1.5, 0.16, 40]} />
            <meshStandardMaterial {...material} emissive="#22d3ee" emissiveIntensity={0.6} transparent opacity={0.55} />
          </mesh>
          <mesh position={[0, 0.12, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[1.1, 1.35, 40]} />
            <meshBasicMaterial color="#22d3ee" transparent opacity={0.8} side={THREE.DoubleSide} />
          </mesh>
        </group>
      );
    case 'collectible':
      return (
        <group>
          <mesh castShadow rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.55, 0.55, 0.12, 28]} />
            <meshStandardMaterial color="#ffd166" metalness={0.8} roughness={0.25} emissive="#ffb703" emissiveIntensity={0.25} />
          </mesh>
        </group>
      );
    case 'checkpoint':
      return (
        <group>
          <mesh receiveShadow>
            <cylinderGeometry args={[1.2, 1.2, 0.15, 32]} />
            <meshStandardMaterial color={object.color} emissive={object.color} emissiveIntensity={0.4} transparent opacity={0.7} />
          </mesh>
          <mesh position={[0, 1.4, 0]} castShadow>
            <boxGeometry args={[0.12, 2.8, 0.12]} />
            <meshStandardMaterial color="#ffffff" emissive="#ffffff" emissiveIntensity={0.3} />
          </mesh>
          <mesh position={[0.45, 2.2, 0]}>
            <boxGeometry args={[0.9, 0.55, 0.04]} />
            <meshStandardMaterial color={object.color} emissive={object.color} emissiveIntensity={0.5} />
          </mesh>
        </group>
      );
    case 'light':
      return (
        <group>
          <mesh>
            <sphereGeometry args={[0.25, 16, 12]} />
            <meshStandardMaterial color={object.color} emissive={object.color} emissiveIntensity={1.4} />
          </mesh>
          <pointLight color={object.color} intensity={object.intensity ?? 12} distance={20} />
        </group>
      );
    case 'water':
      return (
        <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <planeGeometry args={[1, 1]} />
          <meshStandardMaterial color={object.color} transparent opacity={0.65} metalness={0.4} roughness={0.1} />
        </mesh>
      );
    case 'door':
      return (
        <group>
          <mesh castShadow receiveShadow position={[0, 0.5, 0]}>
            <boxGeometry args={[1, 1, 1]} />
            <meshStandardMaterial {...material} />
          </mesh>
          <mesh position={[0.3, 0, 0]}>
            <sphereGeometry args={[0.075, 12, 8]} />
            <meshStandardMaterial color="#f2d06b" metalness={0.6} roughness={0.3} />
          </mesh>
        </group>
      );
    case 'npc':
      return (
        <group>
          <mesh position={[0, 0.5, 0]} castShadow>
            <boxGeometry args={[0.7, 1, 0.5]} />
            <meshStandardMaterial {...material} />
          </mesh>
          <mesh position={[0, 1.25, 0]} castShadow>
            <sphereGeometry args={[0.35, 16, 12]} />
            <meshStandardMaterial color="#f2c9a0" />
          </mesh>
        </group>
      );
    case 'terrain':
      return (
        <mesh receiveShadow>
          <boxGeometry args={[1, 1, 1]} />
          <meshStandardMaterial {...material} />
        </mesh>
      );
    case 'model':
      // Scenes are normalized to Kenney model IDs on load. If an unknown ID is
      // encountered, leave it empty rather than drawing a procedural placeholder.
      return null;
    case 'box':
    case 'sphere':
    case 'cylinder':
    case 'cone':
    case 'plane':
    case 'torus':
      return <PrimitiveMesh kind={object.kind} material={material} />;
    default:
      return <PrimitiveMesh kind="box" material={material} />;
  }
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
            <meshBasicMaterial color="#7c5cff" wireframe />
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
        <meshStandardMaterial color="#0b0b13" roughness={1} metalness={0} />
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
  const keys = useRef<Record<string, boolean>>({});
  const velocity = useRef(new THREE.Vector3());
  const playerPosition = useRef(new THREE.Vector3(scene.spawn.position.x, scene.spawn.position.y + 1, scene.spawn.position.z));
  const avatar = useRef<THREE.Group>(null);
  const yaw = useRef(scene.spawn.rotationY);
  const pitch = useRef(0);
  const grounded = useRef(false);
  const dragging = useRef(false);

  useEffect(() => {
    if (is2D) camera.position.set(scene.spawn.position.x, scene.spawn.position.y + 4, scene.spawn.position.z + 28);
    else camera.position.set(scene.spawn.position.x, scene.spawn.position.y + 1.6, scene.spawn.position.z);
    camera.rotation.order = 'YXZ';
    camera.rotation.set(0, yaw.current, 0);
    const element = gl.domElement;
    const down = (event: KeyboardEvent) => {
      if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'ShiftLeft'].includes(event.code)) {
        event.preventDefault();
        keys.current[event.code] = true;
      }
    };
    const up = (event: KeyboardEvent) => {
      keys.current[event.code] = false;
    };
    const pointerDown = () => {
      dragging.current = true;
      try {
        const request = element.requestPointerLock?.();
        if (request && typeof request.catch === 'function') {
          void request.catch(() => undefined);
        }
      } catch {
        // Pointer lock is optional; mouse drag look remains available without it.
      }
    };
    const pointerUp = () => {
      dragging.current = false;
    };
    const move = (event: MouseEvent) => {
      if (!dragging.current) return;
      yaw.current -= event.movementX * 0.0032;
      pitch.current = Math.max(-Math.PI / 2 + 0.05, Math.min(Math.PI / 2 - 0.05, pitch.current - event.movementY * 0.0032));
    };
    const keydown = down;
    window.addEventListener('keydown', keydown);
    window.addEventListener('keyup', up);
    if (!is2D) {
      element.addEventListener('mousedown', pointerDown);
      window.addEventListener('mouseup', pointerUp);
      document.addEventListener('mousemove', move);
    }
    return () => {
      window.removeEventListener('keydown', keydown);
      window.removeEventListener('keyup', up);
      element.removeEventListener('mousedown', pointerDown);
      window.removeEventListener('mouseup', pointerUp);
      document.removeEventListener('mousemove', move);
    };
  }, [camera, gl, is2D, scene]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    if (is2D) {
      const inputX = Number(keys.current.KeyD) - Number(keys.current.KeyA);
      const speed = keys.current.ShiftLeft ? 12 : scene.world.walkSpeed;
      velocity.current.x = THREE.MathUtils.damp(velocity.current.x, inputX * speed, grounded.current ? 16 : 5, dt);
      velocity.current.y -= scene.world.gravity * dt;
      playerPosition.current.x += velocity.current.x * dt;
      playerPosition.current.y += velocity.current.y * dt;
      playerPosition.current.z = scene.spawn.position.z;
      let floor = 0;
      for (const object of scene.objects) {
        if (!object.collidable || object.kind === 'water') continue;
        const halfX = Math.abs(object.scale.x || 1) / 2;
        const halfZ = Math.abs(object.scale.z || 1) / 2;
        const top = object.position.y + Math.abs(object.scale.y || 1) / 2;
        if (playerPosition.current.x > object.position.x - halfX && playerPosition.current.x < object.position.x + halfX && playerPosition.current.z > object.position.z - halfZ && playerPosition.current.z < object.position.z + halfZ && top <= playerPosition.current.y + 0.2) floor = Math.max(floor, top);
      }
      if (playerPosition.current.y <= floor) {
        playerPosition.current.y = floor;
        velocity.current.y = 0;
        grounded.current = true;
      } else grounded.current = false;
      if (keys.current.Space && grounded.current) {
        velocity.current.y = scene.world.jumpVelocity;
        grounded.current = false;
      }
      camera.position.set(playerPosition.current.x, scene.spawn.position.y + 4, scene.spawn.position.z + 28);
      avatar.current?.position.copy(playerPosition.current);
      return;
    }
    camera.rotation.set(pitch.current, yaw.current, 0);
    const speed = keys.current.ShiftLeft ? 12 : scene.world.walkSpeed;
    const forward = new THREE.Vector3(-Math.sin(yaw.current), 0, -Math.cos(yaw.current));
    const right = new THREE.Vector3(Math.cos(yaw.current), 0, -Math.sin(yaw.current));
    const wish = new THREE.Vector3();
    if (keys.current.KeyW) wish.add(forward);
    if (keys.current.KeyS) wish.sub(forward);
    if (keys.current.KeyD) wish.add(right);
    if (keys.current.KeyA) wish.sub(right);
    if (wish.lengthSq() > 0) wish.normalize().multiplyScalar(speed);
    velocity.current.x = THREE.MathUtils.damp(velocity.current.x, wish.x, 14, dt);
    velocity.current.z = THREE.MathUtils.damp(velocity.current.z, wish.z, 14, dt);
    velocity.current.y -= scene.world.gravity * dt;

    camera.position.x += velocity.current.x * dt;
    camera.position.z += velocity.current.z * dt;
    camera.position.y += velocity.current.y * dt;

    // Simple floor collision against static collidable boxes near the player.
    let floor = 0;
    for (const object of scene.objects) {
      if (!object.collidable || object.kind === 'water') continue;
      const top = object.position.y + (object.scale.y || 1) / 2;
      const halfX = (object.scale.x || 1) / 2;
      const halfZ = (object.scale.z || 1) / 2;
      if (
        camera.position.x > object.position.x - halfX &&
        camera.position.x < object.position.x + halfX &&
        camera.position.z > object.position.z - halfZ &&
        camera.position.z < object.position.z + halfZ
      ) {
        if (top <= camera.position.y + 0.1) floor = Math.max(floor, top);
      }
    }
    const eye = 1.6;
    if (camera.position.y <= floor + eye) {
      camera.position.y = floor + eye;
      velocity.current.y = 0;
      grounded.current = true;
    } else {
      grounded.current = false;
    }
    if (keys.current.Space && grounded.current) {
      velocity.current.y = scene.world.jumpVelocity;
      grounded.current = false;
    }
  });

  return (
    <group ref={avatar} visible={is2D}>
      <mesh position={[0, 0.9, 0]} castShadow><boxGeometry args={[0.62, 0.95, 0.38]} /><meshStandardMaterial color="#7c5cff" roughness={0.62} /></mesh>
      <mesh position={[0, 1.58, 0]} castShadow><sphereGeometry args={[0.28, 14, 10]} /><meshStandardMaterial color="#f2c9a0" roughness={0.72} /></mesh>
      <mesh position={[-0.17, 0.28, 0]} castShadow><boxGeometry args={[0.2, 0.52, 0.22]} /><meshStandardMaterial color="#aab4c8" roughness={0.75} /></mesh>
      <mesh position={[0.17, 0.28, 0]} castShadow><boxGeometry args={[0.2, 0.52, 0.22]} /><meshStandardMaterial color="#aab4c8" roughness={0.75} /></mesh>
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
