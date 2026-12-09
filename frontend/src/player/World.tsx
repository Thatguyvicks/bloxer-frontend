import { Suspense, useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import type { Socket } from 'socket.io-client';
import type { PlayerNetState, SceneData, SceneObject } from '@bloxer/shared';
import { KENNEY_ASSETS, SOCKET_EVENTS } from '@bloxer/shared';
import { usePlayerInput } from './input';
import { WorldAtmosphere } from './Atmosphere';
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
    emissiveIntensity: object.material === 'neon' ? 0.55 : 0,
  };
}

function Geometry({ kind }: { kind: string }) {
  switch (kind) {
    case 'sphere':
      return <sphereGeometry args={[0.5, 18, 12]} />;
    case 'cylinder':
      return <cylinderGeometry args={[0.5, 0.5, 1, 18]} />;
    case 'cone':
      return <coneGeometry args={[0.5, 1, 18]} />;
    case 'torus':
      return <torusGeometry args={[0.35, 0.15, 10, 20]} />;
    case 'plane':
      return <planeGeometry args={[1, 1]} />;
    default:
      return <boxGeometry args={[1, 1, 1]} />;
  }
}

function ObjectView({ object }: { object: SceneObject }) {
  const material = materialFor(object);
  if (object.assetId && KENNEY_ASSETS.some((item) => item.id === object.assetId)) return <KenneyModel assetId={object.assetId} />;

  switch (object.kind) {
    case 'spawn':
      return (
        <mesh receiveShadow>
          <cylinderGeometry args={[1.5, 1.5, 0.16, 32]} />
          <meshStandardMaterial color="#22d3ee" emissive="#22d3ee" emissiveIntensity={0.5} transparent opacity={0.45} />
        </mesh>
      );
    case 'collectible':
      return (
        <mesh castShadow rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.55, 0.55, 0.12, 24]} />
          <meshStandardMaterial color="#ffd166" metalness={0.8} roughness={0.25} emissive="#ffb703" emissiveIntensity={0.3} />
        </mesh>
      );
    case 'checkpoint':
      return (
        <group>
          <mesh receiveShadow>
            <cylinderGeometry args={[1.2, 1.2, 0.15, 28]} />
            <meshStandardMaterial color={object.color} emissive={object.color} emissiveIntensity={0.5} transparent opacity={0.6} />
          </mesh>
          <mesh position={[0, 1.4, 0]}>
            <boxGeometry args={[0.1, 2.8, 0.1]} />
            <meshStandardMaterial color="#ffffff" emissive="#ffffff" emissiveIntensity={0.4} />
          </mesh>
        </group>
      );
    case 'light':
      return (
        <group>
          <mesh>
            <sphereGeometry args={[0.25, 12, 8]} />
            <meshStandardMaterial color={object.color} emissive={object.color} emissiveIntensity={1.5} />
          </mesh>
          <pointLight color={object.color} intensity={object.intensity ?? 12} distance={20} />
        </group>
      );
    case 'water':
      return (
        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[1, 1]} />
          <meshStandardMaterial color={object.color} transparent opacity={0.6} metalness={0.4} roughness={0.1} />
        </mesh>
      );
    case 'door':
      return (
        <mesh castShadow>
          <boxGeometry args={[1, 1, 1]} />
          <meshStandardMaterial {...material} />
        </mesh>
      );
    case 'npc':
      return (
        <group>
          <mesh position={[0, 0.5, 0]} castShadow>
            <boxGeometry args={[0.7, 1, 0.5]} />
            <meshStandardMaterial {...material} />
          </mesh>
          <mesh position={[0, 1.25, 0]}>
            <sphereGeometry args={[0.33, 12, 8]} />
            <meshStandardMaterial color="#f2c9a0" />
          </mesh>
        </group>
      );
    case 'model':
      // Unknown model IDs are ignored; published scenes are normalized to the
      // bundled Kenney library before they reach the player.
      return null;
    default:
      return (
        <mesh castShadow receiveShadow>
          <Geometry kind={object.kind} />
          <meshStandardMaterial {...material} />
        </mesh>
      );
  }
}

export function GameWorld({
  scene,
  collected,
  hidden,
  quality = 'medium',
}: {
  scene: SceneData;
  collected: Set<string>;
  hidden: Set<string>;
  quality?: 'low' | 'medium' | 'high' | 'ultra';
}) {
  return (
    <>
      <color attach="background" args={[scene.world.skyColor]} />
      <fog attach="fog" args={[scene.world.fogColor, scene.world.fogNear, scene.world.fogFar]} />
      <WorldAtmosphere world={scene.world} quality={quality} />
      {scene.objects.map((object) => {
        if (!object.visible || collected.has(object.id) || hidden.has(object.id)) return null;
        return (
          <group
            key={object.id}
            position={[object.position.x, object.position.y, object.position.z]}
            rotation={[object.rotation.x, object.rotation.y, object.rotation.z]}
            scale={[object.scale.x, object.scale.y, object.scale.z]}
          >
            <Suspense fallback={null}><ObjectView object={object} /></Suspense>
          </group>
        );
      })}
    </>
  );
}

export function WebGLContextMonitor({ onContextChange }: { onContextChange: (lost: boolean) => void }) {
  const { gl } = useThree();

  useEffect(() => {
    const canvas = gl.domElement;
    const onLost = (event: Event) => {
      event.preventDefault();
      onContextChange(true);
    };
    const onRestored = () => onContextChange(false);
    canvas.addEventListener('webglcontextlost', onLost);
    canvas.addEventListener('webglcontextrestored', onRestored);
    return () => {
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('webglcontextrestored', onRestored);
    };
  }, [gl, onContextChange]);

  return null;
}

export function RemotePlayers({ players, selfId }: { players: PlayerNetState[]; selfId: string }) {
  const playerModels = KENNEY_ASSETS.filter((asset) => asset.type === 'character');
  return (
    <>
      {players
        .filter((player) => player.userId !== selfId)
        .map((player) => (
          <group key={player.id} position={[player.position.x, player.position.y, player.position.z]} rotation={[0, player.rotationY, 0]}>
            {playerModels.length > 0 ? <Suspense fallback={null}><KenneyModel assetId={playerModels[[...player.id].reduce((sum, char) => sum + char.charCodeAt(0), 0) % playerModels.length]!.id} /></Suspense> : <>
            <mesh position={[0, 0.8, 0]} castShadow>
              <boxGeometry args={[0.75, 1.1, 0.45]} />
              <meshStandardMaterial color="#7c5cff" roughness={0.6} />
            </mesh>
            <mesh position={[0, 1.65, 0]} castShadow>
              <boxGeometry args={[0.62, 0.62, 0.62]} />
              <meshStandardMaterial color="#f2c9a0" roughness={0.7} />
            </mesh>
            <mesh position={[-0.5, 0.75, 0]} castShadow>
              <boxGeometry args={[0.22, 0.95, 0.28]} />
              <meshStandardMaterial color="#f2c9a0" roughness={0.7} />
            </mesh>
            <mesh position={[0.5, 0.75, 0]} castShadow>
              <boxGeometry args={[0.22, 0.95, 0.28]} />
              <meshStandardMaterial color="#f2c9a0" roughness={0.7} />
            </mesh>
            </>}
            <Html center position={[0, 2.35, 0]} distanceFactor={16} zIndexRange={[10, 0]}>
              <div className="pointer-events-none whitespace-nowrap rounded-full bg-black/60 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur">
                {player.displayName}
                {player.score > 0 && <span className="ml-1 text-gold">{player.score}</span>}
              </div>
            </Html>
          </group>
        ))}
    </>
  );
}

interface ControllerProps {
  scene: SceneData;
  socket: Socket | null;
  selfId: string;
  collected: Set<string>;
  onCollect: (objectId: string) => void;
}

export function PlayerController({ scene, socket, collected, onCollect }: ControllerProps) {
  const { camera, gl } = useThree();
  const is2D = scene.world.gameMode === '2d';
  const keys = useRef<Record<string, boolean>>({});
  const avatar = useRef<THREE.Group>(null);
  const position = useRef(new THREE.Vector3(scene.spawn.position.x, scene.spawn.position.y + 1, scene.spawn.position.z));
  const velocity = useRef(new THREE.Vector3());
  const yaw = useRef(scene.spawn.rotationY ?? 0);
  const pitch = useRef(0);
  const grounded = useRef(false);
  const dragging = useRef(false);
  const lastSent = useRef(0);
  const lastCollectCheck = useRef(0);
  const animation = useRef<'idle' | 'walk' | 'run' | 'jump'>('idle');
  const lastPosition = useRef(new THREE.Vector3());
  const lastRotation = useRef(yaw.current);

  const collidable = useMemo(() => scene.objects.filter((object) => object.collidable && object.visible && object.kind !== 'water'), [scene.objects]);
  const collisionGrid = useMemo(() => {
    const cellSize = 24;
    const cells = new Map<string, SceneObject[]>();
    const large: SceneObject[] = [];
    for (const object of collidable) {
      const halfX = Math.abs(object.scale.x || 1) / 2;
      const halfZ = Math.abs(object.scale.z || 1) / 2;
      const minX = Math.floor((object.position.x - halfX) / cellSize);
      const maxX = Math.floor((object.position.x + halfX) / cellSize);
      const minZ = Math.floor((object.position.z - halfZ) / cellSize);
      const maxZ = Math.floor((object.position.z + halfZ) / cellSize);
      if ((maxX - minX + 1) * (maxZ - minZ + 1) > 256) {
        large.push(object);
        continue;
      }
      for (let x = minX; x <= maxX; x += 1) {
        for (let z = minZ; z <= maxZ; z += 1) {
          const key = `${x}:${z}`;
          const bucket = cells.get(key);
          if (bucket) bucket.push(object);
          else cells.set(key, [object]);
        }
      }
    }
    return { cellSize, cells, large };
  }, [collidable]);
  const collectibles = useMemo(
    () => scene.objects.filter((object) => object.kind === 'collectible' || object.tag === 'coin' || object.kind === 'checkpoint' || object.tag === 'checkpoint'),
    [scene.objects],
  );

  useEffect(() => {
    if (is2D) camera.position.set(position.current.x, scene.spawn.position.y + 4, scene.spawn.position.z + 28);
    else camera.position.set(position.current.x, position.current.y + 1.6, position.current.z);
    camera.rotation.order = 'YXZ';
    camera.rotation.set(0, yaw.current, 0);
  }, [camera, is2D, scene.spawn]);

  useEffect(() => {
    const down = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'ShiftLeft', 'KeyE'].includes(event.code)) {
        event.preventDefault();
        keys.current[event.code] = true;
        if (event.code === 'Space') usePlayerInput.getState().setJump(true);
        if (event.code === 'KeyE') usePlayerInput.getState().setInteract(true);
      }
    };
    const up = (event: KeyboardEvent) => {
      keys.current[event.code] = false;
    };
    const blur = () => {
      keys.current = {};
      usePlayerInput.getState().setMove(0, 0);
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
    };
  }, []);

  useEffect(() => {
    if (is2D) return;
    const element = gl.domElement;
    let lastX = 0;
    let lastY = 0;
    const pointerDown = (event: PointerEvent) => {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      dragging.current = true;
      lastX = event.clientX;
      lastY = event.clientY;
      element.setPointerCapture?.(event.pointerId);
    };
    const pointerMove = (event: PointerEvent) => {
      if (!dragging.current) return;
      const dx = event.clientX - lastX;
      const dy = event.clientY - lastY;
      lastX = event.clientX;
      lastY = event.clientY;
      yaw.current -= dx * 0.0034;
      pitch.current = Math.max(-Math.PI / 2 + 0.05, Math.min(Math.PI / 2 - 0.05, pitch.current - dy * 0.0034));
    };
    const pointerUp = (event: PointerEvent) => {
      dragging.current = false;
      try {
        element.releasePointerCapture?.(event.pointerId);
      } catch {
        /* no capture */
      }
    };
    element.addEventListener('pointerdown', pointerDown);
    element.addEventListener('pointermove', pointerMove);
    window.addEventListener('pointerup', pointerUp);
    return () => {
      element.removeEventListener('pointerdown', pointerDown);
      element.removeEventListener('pointermove', pointerMove);
      window.removeEventListener('pointerup', pointerUp);
    };
  }, [gl, is2D]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const input = usePlayerInput.getState();
    const look = input.consumeLook();
    if (!is2D && (look.x || look.y)) {
      yaw.current -= look.x * 0.004;
      pitch.current = Math.max(-Math.PI / 2 + 0.05, Math.min(Math.PI / 2 - 0.05, pitch.current - look.y * 0.004));
    }
    if (is2D) camera.rotation.set(0, 0, 0);
    else camera.rotation.set(pitch.current, yaw.current, 0);

    const forwardX = -Math.sin(yaw.current);
    const forwardZ = -Math.cos(yaw.current);
    const rightX = Math.cos(yaw.current);
    const rightZ = -Math.sin(yaw.current);
    let inputX = input.moveX + (keys.current.KeyD ? 1 : 0) - (keys.current.KeyA ? 1 : 0);
    let inputY = input.moveY + (keys.current.KeyW ? 1 : 0) - (keys.current.KeyS ? 1 : 0);
    if (is2D) inputY = 0;
    const magnitude = Math.hypot(inputX, inputY);
    if (magnitude > 1) {
      inputX /= magnitude;
      inputY /= magnitude;
    }
    const sprinting = input.sprint || keys.current.ShiftLeft;
    const speed = scene.world.walkSpeed * (sprinting ? 1.6 : 1);
    const wishX = is2D ? inputX * speed : (forwardX * inputY + rightX * inputX) * speed;
    const wishZ = is2D ? 0 : (forwardZ * inputY + rightZ * inputX) * speed;

    velocity.current.x = THREE.MathUtils.damp(velocity.current.x, wishX, grounded.current ? 16 : 5, dt);
    velocity.current.z = THREE.MathUtils.damp(velocity.current.z, wishZ, grounded.current ? 16 : 5, dt);
    velocity.current.y -= scene.world.gravity * dt;

    position.current.x += velocity.current.x * dt;
    if (!is2D) position.current.z += velocity.current.z * dt;
    else position.current.z = scene.spawn.position.z;
    position.current.y += velocity.current.y * dt;
    position.current.x = THREE.MathUtils.clamp(position.current.x, -240, 240);
    position.current.z = THREE.MathUtils.clamp(position.current.z, -240, 240);

    let floor = 0;
    const cellX = Math.floor(position.current.x / collisionGrid.cellSize);
    const cellZ = Math.floor(position.current.z / collisionGrid.cellSize);
    const candidates = collisionGrid.cells.get(`${cellX}:${cellZ}`) ?? [];
    for (const object of candidates) {
      const halfX = Math.abs(object.scale.x || 1) / 2;
      const halfY = Math.abs(object.scale.y || 1) / 2;
      const halfZ = Math.abs(object.scale.z || 1) / 2;
      const top = object.position.y + halfY;
      if (
        position.current.x > object.position.x - halfX &&
        position.current.x < object.position.x + halfX &&
        position.current.z > object.position.z - halfZ &&
        position.current.z < object.position.z + halfZ &&
        top <= position.current.y + 0.35
      ) floor = Math.max(floor, top);
    }
    for (const object of collisionGrid.large) {
      const halfX = Math.abs(object.scale.x || 1) / 2;
      const halfY = Math.abs(object.scale.y || 1) / 2;
      const halfZ = Math.abs(object.scale.z || 1) / 2;
      const top = object.position.y + halfY;
      if (
        position.current.x > object.position.x - halfX &&
        position.current.x < object.position.x + halfX &&
        position.current.z > object.position.z - halfZ &&
        position.current.z < object.position.z + halfZ &&
        top <= position.current.y + 0.35
      ) {
        floor = Math.max(floor, top);
      }
    }
    if (position.current.y <= floor) {
      position.current.y = floor;
      velocity.current.y = 0;
      grounded.current = true;
    } else {
      grounded.current = false;
    }

    if ((input.consumeJump() || keys.current.Space) && grounded.current) {
      velocity.current.y = scene.world.jumpVelocity;
      grounded.current = false;
    }

    const serverRespawn = input.consumeRespawn();
    if (serverRespawn) {
      position.current.set(serverRespawn.x, serverRespawn.y + 1, serverRespawn.z);
      velocity.current.set(0, 0, 0);
      grounded.current = false;
    } else if (position.current.y < -30) {
      const checkpoint = input.checkpoint ?? scene.spawn.position;
      position.current.set(checkpoint.x, checkpoint.y + 2, checkpoint.z);
      velocity.current.set(0, 0, 0);
    }

    if (is2D) {
      camera.position.set(position.current.x, scene.spawn.position.y + 4, scene.spawn.position.z + 28);
      avatar.current?.position.set(position.current.x, position.current.y, position.current.z);
      avatar.current?.rotation.set(0, 0, 0);
    } else {
      camera.position.set(position.current.x, position.current.y + 1.6, position.current.z);
    }

    const moving = Math.hypot(velocity.current.x, velocity.current.z) > 0.6;
    animation.current = !grounded.current ? 'jump' : moving ? (sprinting ? 'run' : 'walk') : 'idle';

    const now = performance.now();
    const moved = lastPosition.current.distanceTo(position.current) > 0.03 || Math.abs(lastRotation.current - yaw.current) > 0.02;
    if (socket && moved && now - lastSent.current > 60) {
      lastSent.current = now;
      socket.emit(SOCKET_EVENTS.MOVE, {
        position: { x: position.current.x, y: position.current.y, z: position.current.z },
        rotationY: yaw.current,
        animation: animation.current,
      });
      lastPosition.current.copy(position.current);
      lastRotation.current = yaw.current;
    }

    if (socket && now - lastCollectCheck.current > 300) {
      lastCollectCheck.current = now;
      const interact = input.consumeInteract();
      for (const object of collectibles) {
        if (collected.has(object.id)) continue;
        const distance = Math.hypot(
          position.current.x - object.position.x,
          position.current.y - object.position.y,
          position.current.z - object.position.z,
        );
        if (distance <= (interact ? 5 : 2.8)) {
          onCollect(object.id);
          break;
        }
      }
    }
  });

  return (
    <group ref={avatar} visible={is2D}>
      <mesh position={[0, 0.9, 0]} castShadow>
        <boxGeometry args={[0.62, 0.95, 0.38]} />
        <meshStandardMaterial color="#7c5cff" roughness={0.62} />
      </mesh>
      <mesh position={[0, 1.58, 0]} castShadow>
        <sphereGeometry args={[0.28, 14, 10]} />
        <meshStandardMaterial color="#f2c9a0" roughness={0.72} />
      </mesh>
      <mesh position={[-0.17, 0.28, 0]} castShadow>
        <boxGeometry args={[0.2, 0.52, 0.22]} />
        <meshStandardMaterial color="#aab4c8" roughness={0.75} />
      </mesh>
      <mesh position={[0.17, 0.28, 0]} castShadow>
        <boxGeometry args={[0.2, 0.52, 0.22]} />
        <meshStandardMaterial color="#aab4c8" roughness={0.75} />
      </mesh>
    </group>
  );
}
