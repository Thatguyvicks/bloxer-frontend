import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import type { Socket } from 'socket.io-client';
import type { AvatarConfig, PlayerNetState, SceneData, SceneObject, Vec3 } from '@bloxer/shared';
import { DEFAULT_AVATAR_CONFIG, SOCKET_EVENTS, resolveKenneyAsset, sceneObjectHalfExtents } from '@bloxer/shared';
import { usePlayerInput } from './input';
import { WorldAtmosphere } from './Atmosphere';
import { KenneyModel } from '../assets/KenneyModel';
import { getControlSettings } from '../store/controls';
import { GENRES, isCheckpoint, isCollectible, isEnemyObject, isFinish, isInteractable, objectPosition3D, objectRotation3D, objectVisibleAt } from './gameplay';
import { playerState } from './playerState';
import { useGameRuntime } from './runtime';
import { playSfx } from './audio';

function ObjectView({ object, fitHeight }: { object: SceneObject; fitHeight?: number }) {
  const asset = resolveKenneyAsset(object);
  if (object.kind === 'light') {
    return (
      <group>
        <KenneyModel assetId={asset.id} />
        <pointLight color={object.color} intensity={object.intensity ?? 12} distance={20} />
      </group>
    );
  }
  return <KenneyModel assetId={asset.id} fitHeight={fitHeight} animation={object.motion3d ? 'walk' : undefined} />;
}

function WaterSurface({ object }: { object: SceneObject }) {
  const material = useRef<THREE.ShaderMaterial>(null);
  useFrame(({ clock }) => {
    if (material.current) material.current.uniforms.uTime.value = clock.elapsedTime;
  });
  const lake = object.id === 'moonlake';
  const width = lake ? object.scale.x : object.scale.x * 2;
  const length = lake ? object.scale.z * 0.48 : object.scale.z;
  return (
    <mesh position={[object.position.x, object.position.y, object.position.z]} rotation={[-Math.PI / 2, 0, 0]}>
      {lake
        ? <circleGeometry args={[Math.min(width, object.scale.z) * 0.38, 48, 1]} />
        : <planeGeometry args={[width, length, 24, 2]} />}
      <shaderMaterial
        ref={material}
        transparent
        depthWrite={false}
        side={THREE.DoubleSide}
        uniforms={{ uTime: { value: 0 }, uTint: { value: new THREE.Color('#267f99') } }}
        vertexShader={`uniform float uTime; varying vec2 vUv; varying float vWave; void main(){ vUv=uv; vec3 p=position; float wave=sin(p.x*0.13+uTime*1.1)*0.055+cos(p.y*0.19-uTime*0.8)*0.045; p.z+=wave; vWave=wave; gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.0); }`}
        fragmentShader={`uniform vec3 uTint; uniform float uTime; varying vec2 vUv; varying float vWave; void main(){ float glint=0.5+0.5*sin(vUv.x*34.0+vUv.y*27.0+uTime*0.8); vec3 color=mix(uTint*0.72,vec3(0.54,0.83,0.87),glint*0.22+vWave*1.5); gl_FragColor=vec4(color,0.76); }`}
      />
    </mesh>
  );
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
  const objectRefs = useRef(new Map<string, THREE.Group>());
  const lastChunkCheck = useRef(0);
  const [chunkCenter, setChunkCenter] = useState(() => ({ x: scene.spawn.position.x, z: scene.spawn.position.z }));
  const visibleObjects = useMemo(
    () => scene.objects.filter((object) => {
      if (!object.visible || object.kind === 'water' || isEnemyObject(object) || object.aiVehicle) return false;
      const half = sceneObjectHalfExtents(object);
      return Math.hypot(Math.max(0, Math.abs(object.position.x - chunkCenter.x) - half.x), Math.max(0, Math.abs(object.position.z - chunkCenter.z) - half.z)) < 150;
    }),
    [scene.objects, chunkCenter],
  );
  const nearbyWater = useMemo(() => scene.objects.filter((object) => object.kind === 'water' &&
    Math.hypot(object.position.x - chunkCenter.x, object.position.z - chunkCenter.z) < 180), [scene.objects, chunkCenter]);

  useFrame(({ clock }) => {
    if (clock.elapsedTime - lastChunkCheck.current < 0.35) return;
    lastChunkCheck.current = clock.elapsedTime;
    if (Math.hypot(playerState.x - chunkCenter.x, playerState.z - chunkCenter.z) > 38) {
      setChunkCenter({ x: playerState.x, z: playerState.z });
    }
  });

  useFrame(({ clock }) => {
    const time = clock.elapsedTime;
    for (const object of visibleObjects) {
      const group = objectRefs.current.get(object.id);
      if (!group) continue;
      const visible = !collected.has(object.id) && !hidden.has(object.id) && object.visible && objectVisibleAt(object, time);
      group.visible = visible;
      if (!visible) continue;
      const position = objectPosition3D(object, time);
      const rotation = objectRotation3D(object, time);
      group.position.set(position.x, position.y, position.z);
      group.rotation.set(rotation.x, rotation.y, rotation.z);
    }
  });

  return (
    <>
      <color attach="background" args={[scene.world.skyColor]} />
      <fog attach="fog" args={[scene.world.fogColor, scene.world.fogNear, scene.world.fogFar]} />
      <WorldAtmosphere world={scene.world} quality={quality} />
      {nearbyWater.map((object) => <WaterSurface key={object.id} object={object} />)}
      {visibleObjects.map((object) => {
        if (!object.visible) return null;
        const asset = resolveKenneyAsset(object);
        const character = asset.type === 'character';
        return (
          <group
            key={object.id}
            ref={(node) => { if (node) objectRefs.current.set(object.id, node); else objectRefs.current.delete(object.id); }}
            position={[object.position.x, object.position.y, object.position.z]}
            rotation={[object.rotation.x, object.rotation.y, object.rotation.z]}
            scale={character ? [1, 1, 1] : [object.scale.x, object.scale.y, object.scale.z]}
          >
            <Suspense fallback={null}><ObjectView object={object} fitHeight={character ? 1.7 : undefined} /></Suspense>
            {(isFinish(object) || (isCheckpoint(object) && object.tag === 'finish')) && (
              <mesh position={[0, 0.25, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                <torusGeometry args={[1.6, 0.09, 8, 36]} />
                <meshBasicMaterial color="#22d3ee" transparent opacity={0.85} />
              </mesh>
            )}
            {isInteractable(object) && (
              <mesh position={[0, 2.4, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                <torusGeometry args={[0.35, 0.04, 6, 20]} />
                <meshBasicMaterial color="#facc15" transparent opacity={0.8} />
              </mesh>
            )}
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
  return (
    <>
      {players
        .filter((player) => player.userId !== selfId)
        .map((player) => (
          <group key={player.id} position={[player.position.x, player.position.y, player.position.z]} rotation={[0, player.rotationY + Math.PI, 0]}>
            <Suspense fallback={null}>
              <KenneyModel
                assetId={(player.avatarConfig ?? DEFAULT_AVATAR_CONFIG).characterAssetId}
                animation={player.emoteId ?? player.animation}
                fitHeight={1.75}
                appearance={player.avatarConfig ?? DEFAULT_AVATAR_CONFIG}
              />
            </Suspense>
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

/** Local third-person avatar driven by the mutable player state (no per-frame React renders). */
function CharacterAvatar({ avatarConfig, emoteId }: { avatarConfig: AvatarConfig; emoteId?: string }) {
  const [clip, setClip] = useState<string>('idle');
  const current = useRef<string>('idle');
  useFrame(() => {
    const next = emoteId ?? (playerState.crouching ? 'crouch' : playerState.animation);
    if (next !== current.current) {
      current.current = next;
      setClip(next);
    }
  });
  return <KenneyModel assetId={avatarConfig.characterAssetId} animation={clip} fitHeight={1.75} appearance={avatarConfig} />;
}

interface ControllerProps {
  scene: SceneData;
  socket: Socket | null;
  selfId: string;
  avatarConfig?: AvatarConfig;
  serverPosition?: Vec3;
  emoteId?: string;
  collected: Set<string>;
  onCollect: (objectId: string) => void;
  onInteract: (object: SceneObject) => void;
  onFinish: () => void;
}

const PLAYER_RADIUS = 0.4;

export function PlayerController({ scene, socket, selfId, avatarConfig = DEFAULT_AVATAR_CONFIG, serverPosition, emoteId, collected, onCollect, onInteract, onFinish }: ControllerProps) {
  const { camera, gl } = useThree();
  const genre = useGameRuntime((state) => state.genre);
  const isRacing = genre === 'racing';
  const keys = useRef<Record<string, boolean>>({});
  const avatar = useRef<THREE.Group>(null);
  const position = useRef(new THREE.Vector3(scene.spawn.position.x, scene.spawn.position.y + 1, scene.spawn.position.z));
  const serverPositionRef = useRef(new THREE.Vector3());
  const hasServerPosition = useRef(false);
  const velocity = useRef(new THREE.Vector3());
  const yaw = useRef(scene.spawn.rotationY ?? 0);
  const targetYaw = useRef(scene.spawn.rotationY ?? 0);
  const pitch = useRef(0);
  const targetPitch = useRef(0);
  const grounded = useRef(false);
  const jumps = useRef(0);
  const jumpBuffer = useRef(0);
  const coyoteTime = useRef(0);
  const swimming = useRef(false);
  const cameraMode = useRef<'first' | 'third'>('third');
  const cameraDistance = useRef(4.7);
  const vehicleSpeed = useRef(0);
  const dragging = useRef(false);
  const lastSent = useRef(0);
  const lastCollectCheck = useRef(0);
  const lastHud = useRef(0);
  const lastHazard = useRef(0);
  const lastFinish = useRef(0);
  const lastStep = useRef(0);
  const animation = useRef<'idle' | 'walk' | 'run' | 'jump'>('idle');
  const lastPosition = useRef(new THREE.Vector3());
  const lastRotation = useRef(yaw.current);
  const checkpointsPassed = useRef(new Set<string>());
  const lap = useRef(1);
  const dynamicPrev = useRef(new Map<string, THREE.Vector3>());
  const standingOn = useRef<string | null>(null);
  const roundStartedAt = useRef<number | null>(null);

  useEffect(() => {
    if (!serverPosition || ![serverPosition.x, serverPosition.y, serverPosition.z].every(Number.isFinite)) return;
    serverPositionRef.current.set(serverPosition.x, serverPosition.y, serverPosition.z);
    hasServerPosition.current = true;
  }, [serverPosition?.x, serverPosition?.y, serverPosition?.z]);

  const collidable = useMemo(
    () => scene.objects.filter((object) => object.collidable && object.visible && object.kind !== 'water' && !object.disappear3d),
    [scene.objects],
  );
  const timedPlatforms = useMemo(
    () => scene.objects.filter((object) => object.collidable && object.disappear3d),
    [scene.objects],
  );
  const waterBodies = useMemo(() => scene.objects.filter((object) => object.kind === 'water'), [scene.objects]);
  const collectibles = useMemo(
    () => scene.objects.filter((object) => isCollectible(object) || isCheckpoint(object)),
    [scene.objects],
  );
  const interactables = useMemo(() => scene.objects.filter(isInteractable), [scene.objects]);
  const finishes = useMemo(() => {
    const explicit = scene.objects.filter((object) => isFinish(object) || object.tag === 'finish');
    if (explicit.length) return explicit;
    // Legacy scenes used a plain checkpoint banner as their goal. The finish
    // trigger is additionally gated on the current objective, so treating the
    // last checkpoint as a finish candidate is safe for collect objectives too.
    const checkpoints = scene.objects.filter((object) => isCheckpoint(object));
    return checkpoints.slice(-1);
  }, [scene.objects]);
  const hazards = useMemo(
    () => scene.objects.filter((object) => object.tag === 'hazard' || (object.damage ?? 0) > 0),
    [scene.objects],
  );
  const raceCheckpoints = useMemo(() => scene.objects.filter(isCheckpoint), [scene.objects]);

  useEffect(() => {
    const preference = getControlSettings().cameraPreference;
    cameraMode.current = preference === 'auto' ? GENRES[genre].defaultCamera : preference;
    pitch.current = 0;
    targetPitch.current = 0;
    camera.rotation.order = 'YXZ';
  }, [camera, genre]);

  useEffect(() => {
    const down = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      const input = usePlayerInput.getState();
      if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'ShiftLeft', 'ShiftRight', 'KeyE', 'KeyF', 'KeyR', 'KeyC', 'KeyV', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.code)) {
        event.preventDefault();
        keys.current[event.code] = true;
        if (event.code === 'Space') input.setJump(true);
        if (event.code === 'KeyE') input.setInteract(true);
        if (event.code === 'KeyF') input.setFire(true);
        if (event.code === 'KeyR') input.setReload(true);
        if (event.code === 'KeyC') input.setCrouch(true);
        if (event.code === 'KeyV') input.toggleCamera();
      }
      if (['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5'].includes(event.code)) {
        input.selectWeapon(Number(event.code.slice(-1)) - 1);
      }
    };
    const up = (event: KeyboardEvent) => {
      keys.current[event.code] = false;
      if (event.code === 'KeyF') usePlayerInput.getState().setFire(false);
      if (event.code === 'KeyC') usePlayerInput.getState().setCrouch(false);
    };
    const blur = () => {
      keys.current = {};
      usePlayerInput.getState().setMove(0, 0);
      usePlayerInput.getState().setFire(false);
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
    const element = gl.domElement;
    let lastX = 0;
    let lastY = 0;
    const pointerDown = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') return;
      if (event.button !== 0) return;
      dragging.current = true;
      lastX = event.clientX;
      lastY = event.clientY;
      usePlayerInput.getState().setFire(true);
      element.setPointerCapture?.(event.pointerId);
    };
    const pointerMove = (event: PointerEvent) => {
      if (!dragging.current || event.pointerType !== 'mouse') return;
      const settings = getControlSettings();
      const dx = event.clientX - lastX;
      const dy = event.clientY - lastY;
      lastX = event.clientX;
      lastY = event.clientY;
      targetYaw.current -= dx * 0.0034 * settings.sensitivity;
      targetPitch.current = THREE.MathUtils.clamp(
        targetPitch.current - dy * 0.0034 * settings.sensitivity * (settings.invertY ? -1 : 1),
        -Math.PI / 2 + 0.06,
        Math.PI / 2 - 0.06,
      );
    };
    const pointerUp = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') return;
      dragging.current = false;
      usePlayerInput.getState().setFire(false);
      try { element.releasePointerCapture?.(event.pointerId); } catch { /* no capture */ }
    };
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      cameraDistance.current = THREE.MathUtils.clamp(cameraDistance.current + Math.sign(event.deltaY) * 0.5, 2.2, 9);
    };
    element.addEventListener('wheel', wheel, { passive: false });
    element.addEventListener('pointerdown', pointerDown);
    element.addEventListener('pointermove', pointerMove);
    window.addEventListener('pointerup', pointerUp);
    return () => {
      element.removeEventListener('wheel', wheel);
      element.removeEventListener('pointerdown', pointerDown);
      element.removeEventListener('pointermove', pointerMove);
      window.removeEventListener('pointerup', pointerUp);
    };
  }, [gl]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const input = usePlayerInput.getState();
    const runtime = useGameRuntime.getState();
    const now = performance.now();
    // Local prediction remains immediate; reconcile toward the latest server
    // snapshot so accepted server positions correct client movement over time.
    if (runtime.status === 'playing' && hasServerPosition.current) {
      const target = serverPositionRef.current;
      const error = position.current.distanceTo(target);
      if (error > 2.5) {
        position.current.copy(target);
        velocity.current.multiplyScalar(0.35);
      } else if (error > 0.06) {
        position.current.lerp(target, 1 - Math.exp(-8 * dt));
      }
    }
    const settings = getControlSettings();
    if (runtime.status === 'playing') {
      if (roundStartedAt.current === null) roundStartedAt.current = state.clock.elapsedTime;
    } else {
      roundStartedAt.current = null;
    }

    const look = input.consumeLook();
    if (look.x || look.y) {
      const factor = 0.0052 * settings.sensitivity;
      targetYaw.current -= look.x * factor;
      targetPitch.current = THREE.MathUtils.clamp(
        targetPitch.current - look.y * factor * (settings.invertY ? -1 : 1),
        -Math.PI / 2 + 0.06,
        Math.PI / 2 - 0.06,
      );
    }
    if (input.consumeCameraToggle()) {
      cameraMode.current = cameraMode.current === 'third' ? 'first' : 'third';
      runtime.notify(cameraMode.current === 'third' ? 'Third-person camera' : 'First-person camera', 'info');
    }

    const smoothing = 1 - Math.exp(-24 * dt);
    yaw.current += (targetYaw.current - yaw.current) * smoothing;
    pitch.current += (targetPitch.current - pitch.current) * smoothing;
    playerState.yaw = yaw.current;
    playerState.pitch = pitch.current;

    const playing = runtime.status === 'playing';
    const racing = isRacing && playing;
    let sprinting = input.sprint || keys.current.ShiftLeft || keys.current.ShiftRight;
    let crouching = input.crouch || keys.current.KeyC;

    const jumpPressed = playing && !racing ? input.consumeJump() : false;
    if (jumpPressed) jumpBuffer.current = 0.13;
    else jumpBuffer.current = Math.max(0, jumpBuffer.current - dt);
    coyoteTime.current = grounded.current ? 0.12 : Math.max(0, coyoteTime.current - dt);
    const maxJumps = genre === 'obby' ? 2 : 1;
    const time = state.clock.elapsedTime;

    const forwardX = -Math.sin(yaw.current);
    const forwardZ = -Math.cos(yaw.current);
    const rightX = Math.cos(yaw.current);
    const rightZ = -Math.sin(yaw.current);

    if (playing && racing) {
      const steer = (keys.current.KeyD || keys.current.ArrowRight ? 1 : 0) - (keys.current.KeyA || keys.current.ArrowLeft ? 1 : 0) + input.moveX;
      const throttle = (keys.current.KeyW || keys.current.ArrowUp ? 1 : 0) - (keys.current.KeyS || keys.current.ArrowDown ? 1 : 0) + input.throttle;
      const braking = input.brake || keys.current.Space || input.handbrake;
      const maxSpeed = (scene.world.walkSpeed ?? 10) * 2.8;
      vehicleSpeed.current = THREE.MathUtils.damp(vehicleSpeed.current, Math.max(0, throttle) * maxSpeed, throttle > 0 ? 1.8 : 4.5, dt);
      if (braking) vehicleSpeed.current = Math.max(0, vehicleSpeed.current - 28 * dt);
      if (throttle < 0) vehicleSpeed.current = Math.max(0, vehicleSpeed.current - 12 * dt);
      if (vehicleSpeed.current < 0.1) vehicleSpeed.current = 0;
      const turnRate = 1.7 * Math.min(1, vehicleSpeed.current / Math.max(1, maxSpeed * 0.35));
      yaw.current -= steer * turnRate * dt * (input.handbrake ? 1.5 : 1);
      targetYaw.current = yaw.current;
      playerState.yaw = yaw.current;
      position.current.x += forwardX * vehicleSpeed.current * dt;
      position.current.z += forwardZ * vehicleSpeed.current * dt;
      velocity.current.set(forwardX * vehicleSpeed.current, 0, forwardZ * vehicleSpeed.current);
      playerState.inVehicle = true;
      playerState.speed = vehicleSpeed.current;
      runtime.setSpeed(vehicleSpeed.current);
    } else if (playing) {
      playerState.inVehicle = false;
    }

    // Desired horizontal motion for this frame.
    let wishX = 0;
    let wishZ = 0;
    if (playing && !racing) {
      let inputX = input.moveX + (keys.current.KeyD || keys.current.ArrowRight ? 1 : 0) - (keys.current.KeyA || keys.current.ArrowLeft ? 1 : 0);
      let inputY = input.moveY + (keys.current.KeyW || keys.current.ArrowUp ? 1 : 0) - (keys.current.KeyS || keys.current.ArrowDown ? 1 : 0);
      const magnitude = Math.hypot(inputX, inputY);
      if (magnitude > 1) { inputX /= magnitude; inputY /= magnitude; }
      const aiming = input.aim || (input.fire && genre === 'fps');
      const speed = (scene.world.walkSpeed ?? 8) * (sprinting ? 1.6 : 1) * (crouching ? 0.5 : 1) * (aiming ? 0.7 : 1);
      wishX = (forwardX * inputY + rightX * inputX) * speed;
      wishZ = (forwardZ * inputY + rightZ * inputX) * speed;
    }

    // World-space colliders built from the same geometry the renderer draws.
    const solids = [...collidable, ...timedPlatforms]
      .filter((object) => Math.abs(object.position.x - position.current.x) < 35 && Math.abs(object.position.z - position.current.z) < 35)
      .filter((object) => objectVisibleAt(object, time))
      .map((object) => {
        const p = objectPosition3D(object, time);
        const half = sceneObjectHalfExtents(object);
        return {
          id: object.id,
          minX: p.x - half.x, maxX: p.x + half.x,
          minY: p.y - half.y, maxY: p.y + half.y,
          minZ: p.z - half.z, maxZ: p.z + half.z,
        };
      });

    let bodyHeight = crouching ? 1.05 : 1.75;
    const insideWater = (x: number, z: number) => waterBodies.some((water) => {
      if (water.id === 'moonlake') return Math.hypot(x - water.position.x, z - water.position.z) < water.scale.x * 0.38;
      const halfWidth = water.scale.x * 0.5;
      const halfLength = water.scale.z * 0.5;
      return Math.abs(x - water.position.x) < halfWidth && Math.abs(z - water.position.z) < halfLength;
    });

    const overlapsColumn = (box: { minX: number; maxX: number; minZ: number; maxZ: number }, x: number, z: number) =>
      x + PLAYER_RADIUS > box.minX && x - PLAYER_RADIUS < box.maxX &&
      z + PLAYER_RADIUS > box.minZ && z - PLAYER_RADIUS < box.maxZ;
    const blockedAbove = solids.some((box) =>
      overlapsColumn(box, position.current.x, position.current.z) &&
      box.minY < position.current.y + 1.75 && box.maxY > position.current.y + 1.05,
    );
    if (blockedAbove) { crouching = true; bodyHeight = 1.05; }
    const overlapsVertical = (box: { minY: number; maxY: number }, y: number) =>
      y + bodyHeight > box.minY + 0.001 && y < box.maxY - 0.001;

    // Carry the player with the platform they are standing on (once per frame).
    if (playing && !racing && standingOn.current) {
      const platform = [...collidable, ...timedPlatforms].find((object) => object.id === standingOn.current);
      const previous = dynamicPrev.current.get(standingOn.current);
      if (platform && previous && objectVisibleAt(platform, time)) {
        const current = objectPosition3D(platform, time);
        position.current.x += current.x - previous.x;
        position.current.y += current.y - previous.y;
        position.current.z += current.z - previous.z;
      }
    }

    const stepPhysics = (sdt: number) => {
      swimming.current = insideWater(position.current.x, position.current.z) && position.current.y < 0.8;
      const speedScale = swimming.current ? 0.7 : 1;
      velocity.current.x = THREE.MathUtils.damp(velocity.current.x, wishX * speedScale, grounded.current ? 16 : 5, sdt);
      velocity.current.z = THREE.MathUtils.damp(velocity.current.z, wishZ * speedScale, grounded.current ? 16 : 5, sdt);
      if (swimming.current) {
        const swimTargetY = -0.35;
        velocity.current.y = THREE.MathUtils.damp(velocity.current.y, THREE.MathUtils.clamp((swimTargetY - position.current.y) * 5, -3, 3), 3, sdt);
        grounded.current = false;
      } else {
        velocity.current.y -= scene.world.gravity * sdt;
      }

      // Move and resolve X.
      position.current.x += velocity.current.x * sdt;
      for (const box of solids) {
        if (!overlapsVertical(box, position.current.y) || !overlapsColumn(box, position.current.x, position.current.z)) continue;
        const stepUp = box.maxY - position.current.y;
        if (grounded.current && stepUp > 0 && stepUp <= 0.55) { position.current.y = box.maxY; continue; }
        if (velocity.current.x > 0) position.current.x = box.minX - PLAYER_RADIUS;
        else if (velocity.current.x < 0) position.current.x = box.maxX + PLAYER_RADIUS;
        else {
          const toLeft = position.current.x - (box.minX - PLAYER_RADIUS);
          const toRight = (box.maxX + PLAYER_RADIUS) - position.current.x;
          position.current.x = toLeft < toRight ? box.minX - PLAYER_RADIUS : box.maxX + PLAYER_RADIUS;
        }
        velocity.current.x = 0;
      }

      // Move and resolve Z.
      position.current.z += velocity.current.z * sdt;
      for (const box of solids) {
        if (!overlapsVertical(box, position.current.y) || !overlapsColumn(box, position.current.x, position.current.z)) continue;
        const stepUp = box.maxY - position.current.y;
        if (grounded.current && stepUp > 0 && stepUp <= 0.55) { position.current.y = box.maxY; continue; }
        if (velocity.current.z > 0) position.current.z = box.minZ - PLAYER_RADIUS;
        else if (velocity.current.z < 0) position.current.z = box.maxZ + PLAYER_RADIUS;
        else {
          const toBack = position.current.z - (box.minZ - PLAYER_RADIUS);
          const toFront = (box.maxZ + PLAYER_RADIUS) - position.current.z;
          position.current.z = toBack < toFront ? box.minZ - PLAYER_RADIUS : box.maxZ + PLAYER_RADIUS;
        }
        velocity.current.z = 0;
      }

      // Move and resolve Y (swept, so thin floors cannot be tunnelled through).
      const previousY = position.current.y;
      position.current.y += velocity.current.y * sdt;
      grounded.current = false;
      let landedTop = -Infinity;
      let landedId: string | null = null;
      for (const box of solids) {
        if (!overlapsColumn(box, position.current.x, position.current.z)) continue;
        if (velocity.current.y <= 0 && previousY >= box.maxY - 0.08 && position.current.y <= box.maxY + 0.02) {
          if (box.maxY > landedTop) { landedTop = box.maxY; landedId = box.id; }
        } else if (velocity.current.y > 0 && previousY + bodyHeight <= box.minY + 0.06 && position.current.y + bodyHeight >= box.minY) {
          position.current.y = box.minY - bodyHeight;
          velocity.current.y = 0;
        }
      }
      if (landedId) {
        position.current.y = landedTop;
        velocity.current.y = 0;
        grounded.current = true;
        jumps.current = 0;
        standingOn.current = landedId;
      } else {
        standingOn.current = null;
      }
    };

    if (playing && !racing) {
      // Fixed sub-steps: stable at any frame-rate, no tunnelling through thin
      // Kenney platforms when a device hitches.
      const stepCount = Math.min(8, Math.max(1, Math.ceil(delta / (1 / 60))));
      const stepDt = Math.min(delta, 0.1) / stepCount;
      for (let step = 0; step < stepCount; step += 1) stepPhysics(stepDt);

      if (jumpBuffer.current > 0 && (grounded.current || coyoteTime.current > 0 || jumps.current < maxJumps || swimming.current)) {
        velocity.current.y = scene.world.jumpVelocity;
        grounded.current = false;
        jumps.current += 1;
        jumpBuffer.current = 0;
        coyoteTime.current = 0;
        swimming.current = false;
        standingOn.current = null;
        playSfx('jump');
      }
    }

    // World dynamic snapshots for next frame's platform carry + camera collision.
    for (const object of [...collidable, ...timedPlatforms]) {
      const current = objectPosition3D(object, time);
      dynamicPrev.current.set(object.id, new THREE.Vector3(current.x, current.y, current.z));
    }

    if (!racing) {
      position.current.x = THREE.MathUtils.clamp(position.current.x, -480, 480);
      position.current.z = THREE.MathUtils.clamp(position.current.z, -480, 480);
    }

    const serverRespawn = input.consumeRespawn();
    if (serverRespawn) {
      position.current.set(serverRespawn.x, serverRespawn.y + 1, serverRespawn.z);
      velocity.current.set(0, 0, 0);
      vehicleSpeed.current = 0;
      grounded.current = false;
    } else if (position.current.y < -35) {
      const checkpoint = input.checkpoint ?? scene.spawn.position;
      position.current.set(checkpoint.x, checkpoint.y + 2, checkpoint.z);
      velocity.current.set(0, 0, 0);
      vehicleSpeed.current = 0;
      grounded.current = false;
      runtime.damage(10);
      runtime.notify('Respawned', 'danger');
      playSfx('hurt');
    }

    // -------- hazards --------
    if (playing && now - lastHazard.current > 900) {
      for (const object of hazards) {
        if (!objectVisibleAt(object, time)) continue;
        const p = objectPosition3D(object, time);
        const extents = sceneObjectHalfExtents(object);
        const half = Math.max(extents.x, extents.y, extents.z);
        if (Math.hypot(position.current.x - p.x, position.current.y - p.y + 0.5, position.current.z - p.z) < half + 0.7) {
          lastHazard.current = now;
          runtime.damage(object.damage ?? 25);
          runtime.notify('Hit a hazard!', 'danger');
          playSfx('hurt');
          break;
        }
      }
    }

    // -------- collectibles & checkpoint --------
    if (playing && now - lastCollectCheck.current > 260) {
      lastCollectCheck.current = now;
      const interact = input.consumeInteract();
      for (const object of collectibles) {
        if (isCheckpoint(object) && genre === 'racing') continue;
        if (collected.has(object.id)) continue;
        const p = objectPosition3D(object, time);
        const distance = Math.hypot(position.current.x - p.x, position.current.y - p.y, position.current.z - p.z);
        if (distance <= (interact ? 5 : 2.8)) {
          onCollect(object.id);
          if (isCheckpoint(object)) playSfx('checkpoint');
          else playSfx('coin');
          break;
        }
      }
      if (interact) {
        let nearest: SceneObject | null = null;
        let best = 4.2;
        for (const object of interactables) {
          const p = objectPosition3D(object, time);
          const distance = Math.hypot(position.current.x - p.x, position.current.y - p.y, position.current.z - p.z);
          if (distance < best) { best = distance; nearest = object; }
        }
        if (nearest) {
          onInteract(nearest);
          playSfx('interact');
        }
      }
    }

    // -------- racing checkpoints + laps --------
    if (racing && now - lastFinish.current > 400 && raceCheckpoints.length) {
      for (const checkpoint of raceCheckpoints) {
        const p = objectPosition3D(checkpoint, time);
        if (Math.hypot(position.current.x - p.x, position.current.z - p.z) < 5 && !checkpointsPassed.current.has(checkpoint.id)) {
          checkpointsPassed.current.add(checkpoint.id);
          playSfx('checkpoint');
          runtime.notify(`Checkpoint ${checkpointsPassed.current.size}/${raceCheckpoints.length}`, 'success');
        }
      }
      if (checkpointsPassed.current.size >= raceCheckpoints.length) {
        checkpointsPassed.current.clear();
        lap.current += 1;
        if (lap.current > runtime.laps) {
          lastFinish.current = now;
          onFinish();
          runtime.win();
          playSfx('win');
        } else {
          runtime.setLap(lap.current);
          runtime.notify(`Lap ${lap.current} of ${runtime.laps}`, 'success');
        }
      }
    }

    // -------- finish line --------
    if (playing && !isRacing && now - lastFinish.current > 700) {
      for (const finish of finishes) {
        const p = objectPosition3D(finish, time);
        if (Math.hypot(position.current.x - p.x, position.current.z - p.z) < 3.2) {
          const objectiveComplete = runtime.objectiveKind === 'finish' || runtime.progress >= runtime.target;
          if (objectiveComplete) {
            lastFinish.current = now;
            onFinish();
            runtime.win();
            playSfx('win');
            break;
          }
          if (now - lastFinish.current > 2500) {
            lastFinish.current = now;
            runtime.notify(`Collect ${Math.max(0, runtime.target - runtime.progress)} more first`, 'info');
          }
        }
      }
    }

    // -------- death / health --------
    if (runtime.status === 'dead') {
      vehicleSpeed.current = 0;
    }

    // -------- camera --------
    const forward = new THREE.Vector3(-Math.sin(yaw.current) * Math.cos(pitch.current), Math.sin(pitch.current), -Math.cos(yaw.current) * Math.cos(pitch.current)).normalize();
    const eye = new THREE.Vector3(position.current.x, position.current.y + (crouching ? 1.05 : 1.55), position.current.z);
    const firstPerson = cameraMode.current === 'first';
    if (firstPerson) {
      camera.position.copy(eye);
      camera.rotation.set(pitch.current, yaw.current, 0);
    } else {
      const distance = isRacing ? 7.2 : cameraDistance.current;
      const desired = eye.clone().addScaledVector(forward, -distance).add(new THREE.Vector3(0, isRacing ? 1.8 : 0.9, 0));
      const clipped = clipCamera(eye, desired, collidable, time);
      camera.position.lerp(clipped, 1 - Math.exp(-(isRacing ? 15 : 18) * dt));
      const lookTarget = eye.clone().add(new THREE.Vector3(0, isRacing ? 0.6 : 0.1, 0));
      camera.lookAt(lookTarget);
    }

    if (avatar.current) {
      const showAvatar = !firstPerson && !isRacing;
      avatar.current.visible = showAvatar;
      avatar.current.position.set(position.current.x, position.current.y, position.current.z);
      // Character meshes face +Z; the controller's forward is -Z at yaw 0.
      avatar.current.rotation.set(0, yaw.current + Math.PI, 0);
    }

    const moving = Math.hypot(velocity.current.x, velocity.current.z) > 0.6;
    animation.current = !grounded.current && !isRacing ? 'jump' : moving ? (sprinting ? 'run' : 'walk') : 'idle';
    playerState.animation = animation.current;
    playerState.x = position.current.x;
    playerState.y = position.current.y;
    playerState.z = position.current.z;
    playerState.speed = isRacing ? vehicleSpeed.current : Math.hypot(velocity.current.x, velocity.current.z);
    playerState.grounded = grounded.current;
    playerState.swimming = swimming.current;
    playerState.crouching = crouching;
    playerState.aiming = input.aim;

    if (now - lastHud.current > 120) {
      lastHud.current = now;
      const elapsed = roundStartedAt.current === null ? 0 : state.clock.elapsedTime - roundStartedAt.current;
      runtime.setTime(elapsed);
      if (!isRacing) runtime.setSpeed(playerState.speed);
      if (runtime.timeLeft !== null && runtime.timeLeft <= 0 && runtime.status === 'playing') {
        runtime.lose('Time ran out');
        playSfx('lose');
      }
    }

    // -------- network sync --------
    if (socket && now - lastSent.current > 60) {
      const moved = lastPosition.current.distanceTo(position.current) > 0.03 || Math.abs(lastRotation.current - yaw.current) > 0.02;
      if (moved) {
        lastSent.current = now;
        socket.emit(SOCKET_EVENTS.MOVE, {
          position: { x: position.current.x, y: position.current.y, z: position.current.z },
          rotationY: yaw.current,
          animation: animation.current,
        });
        lastPosition.current.copy(position.current);
        lastRotation.current = yaw.current;
      }
    }

    if (playing && grounded.current && playerState.speed > 2 && now - lastStep.current > (playerState.speed > 7 ? 300 : 460)) {
      lastStep.current = now;
      const surface = scene.objects.find((object) =>
        object.tag?.startsWith('surface:') &&
        Math.abs(object.position.x - position.current.x) < Math.max(1, sceneObjectHalfExtents(object).x) &&
        Math.abs(object.position.z - position.current.z) < Math.max(1, sceneObjectHalfExtents(object).z),
      )?.tag?.slice('surface:'.length);
      playSfx(surface === 'stone' ? 'footstep-stone' : surface === 'wood' ? 'footstep-wood' : 'footstep-grass');
    }
  });

  return (
    <group ref={avatar} visible={false}>
      <Suspense fallback={null}>
        <CharacterAvatar avatarConfig={avatarConfig} emoteId={emoteId} />
      </Suspense>
    </group>
  );
}

function rayAabb(origin: THREE.Vector3, direction: THREE.Vector3, min: THREE.Vector3, max: THREE.Vector3): number | null {
  let tmin = 0;
  let tmax = Infinity;
  for (const axis of ['x', 'y', 'z'] as const) {
    const d = direction[axis];
    const o = origin[axis];
    if (Math.abs(d) < 1e-6) {
      if (o < min[axis] || o > max[axis]) return null;
      continue;
    }
    let t1 = (min[axis] - o) / d;
    let t2 = (max[axis] - o) / d;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return null;
  }
  return tmin;
}

function clipCamera(eye: THREE.Vector3, desired: THREE.Vector3, objects: SceneObject[], time: number) {
  const direction = desired.clone().sub(eye);
  const length = direction.length();
  if (length < 0.001) return desired;
  direction.normalize();
  let closest = length;
  for (const object of objects) {
    if (!object.collidable || !objectVisibleAt(object, time)) continue;
    const p = objectPosition3D(object, time);
    const half = sceneObjectHalfExtents(object);
    const hit = rayAabb(eye, direction, new THREE.Vector3(p.x - half.x, p.y - half.y, p.z - half.z), new THREE.Vector3(p.x + half.x, p.y + half.y, p.z + half.z));
    if (hit !== null && hit < closest) closest = Math.max(0.8, hit - 0.25);
  }
  return eye.clone().addScaledVector(direction, closest);
}
