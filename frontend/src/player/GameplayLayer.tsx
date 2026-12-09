import { Suspense, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { Socket } from 'socket.io-client';
import { SOCKET_EVENTS } from '@bloxer/shared';
import type { SceneData, SceneObject } from '@bloxer/shared';
import { KenneyModel } from '../assets/KenneyModel';
import { usePlayerInput } from './input';
import { playSfx } from './audio';
import { isEnemyObject, isInteractable } from './gameplay';
import { playerState } from './playerState';
import { useGameRuntime } from './runtime';

interface EnemyRuntime {
  id: string;
  object: SceneObject;
  position: THREE.Vector3;
  home: THREE.Vector3;
  rotationY: number;
  health: number;
  maxHealth: number;
  alive: boolean;
  respawnAt: number;
  lastAttack: number;
  wanderAngle: number;
  chasing: boolean;
}

interface VehicleRuntime {
  id: string;
  object: SceneObject;
  angle: number;
}

function enemyHealthBar(enemy: EnemyRuntime) {
  return enemy.health / enemy.maxHealth;
}

export function GameplayLayer({ scene, socket }: { scene: SceneData; socket?: Socket | null }) {
  const genre = useGameRuntime((state) => state.genre);
  const status = useGameRuntime((state) => state.status);
  const enemyObjects = useMemo(() => scene.objects.filter(isEnemyObject), [scene.objects]);
  const vehicleObjects = useMemo(() => scene.objects.filter((object) => object.aiVehicle), [scene.objects]);
  const interactables = useMemo(() => scene.objects.filter(isInteractable), [scene.objects]);

  const enemies = useMemo<EnemyRuntime[]>(() => enemyObjects.map((object, index) => {
    const config = object.enemy ?? {};
    const maxHealth = config.health ?? (genre === 'fps' ? 80 : genre === 'horror' ? 120 : 60);
    return {
      id: object.id,
      object,
      position: new THREE.Vector3(object.position.x, object.position.y, object.position.z),
      home: new THREE.Vector3(object.position.x, object.position.y, object.position.z),
      rotationY: object.rotation.y,
      health: maxHealth,
      maxHealth,
      alive: true,
      respawnAt: 0,
      lastAttack: 0,
      wanderAngle: index * 1.7,
      chasing: false,
    };
  }), [enemyObjects, genre]);

  const enemyRefs = useRef(new Map<string, THREE.Group>());
  const barRefs = useRef(new Map<string, THREE.Mesh>());
  const vehicleRefs = useRef(new Map<string, THREE.Group>());
  const vehicles = useMemo<VehicleRuntime[]>(() => vehicleObjects.map((object) => ({
    id: object.id,
    object,
    angle: object.aiVehicle?.phase ?? 0,
  })), [vehicleObjects]);

  const runtimeRef = useRef({ lastShot: 0, shotHeld: false, lastHint: 0, lastStep: 0, lastDamageNotice: 0 });

  useFrame((_, delta) => {
    const dt = Math.min(0.05, delta);
    const now = performance.now();
    const runtime = useGameRuntime.getState();
    const input = usePlayerInput.getState();
    const settingsGenre = genre;
    const combatGenre = settingsGenre === 'fps' || settingsGenre === 'horror' || settingsGenre === 'adventure' || settingsGenre === 'rpg' || settingsGenre === 'survival' || settingsGenre === 'exploration';
    const canShoot = settingsGenre === 'fps' || settingsGenre === 'horror';

    if (runtime.status === 'playing') {
      // -------- enemy simulation --------
      for (const enemy of enemies) {
        const group = enemyRefs.current.get(enemy.id);
        const bar = barRefs.current.get(enemy.id);
        if (!enemy.alive) {
          if (group) group.visible = false;
          if (bar) bar.visible = false;
          if (now >= enemy.respawnAt) {
            enemy.alive = true;
            enemy.health = enemy.maxHealth;
            enemy.position.copy(enemy.home);
            if (group) group.visible = true;
          }
          continue;
        }
        if (group) group.visible = true;
        if (bar) {
          bar.visible = true;
          const ratio = Math.max(0.05, enemy.health / enemy.maxHealth);
          bar.scale.x = ratio;
          bar.position.x = -(1 - ratio) * 0.45;
        }
        const dx = playerState.x - enemy.position.x;
        const dz = playerState.z - enemy.position.z;
        const distance = Math.hypot(dx, dz);
        const config = enemy.object.enemy ?? {};
        const aggro = config.aggro ?? 22;
        const speed = config.speed ?? (settingsGenre === 'fps' ? 3.2 : 2.2);
        enemy.chasing = distance < aggro && distance > 0.1;
        if (enemy.chasing) {
          const move = Math.min(speed * dt, Math.max(0, distance - 1.15));
          enemy.position.x += (dx / distance) * move;
          enemy.position.z += (dz / distance) * move;
          enemy.rotationY = Math.atan2(dx, dz);
        } else {
          enemy.wanderAngle += dt * 0.8;
          enemy.position.x = enemy.home.x + Math.cos(enemy.wanderAngle) * 2.5;
          enemy.position.z = enemy.home.z + Math.sin(enemy.wanderAngle) * 2.5;
          enemy.rotationY += dt * 0.4;
        }
        const groundY = enemy.home.y + Math.sin(now / 400 + enemy.wanderAngle) * 0.05;
        enemy.position.y = groundY;
        const attackRange = config.attackRange ?? 1.65;
        if (distance < attackRange && now - enemy.lastAttack > 1100) {
          enemy.lastAttack = now;
          runtime.damage(config.damage ?? 8);
          playSfx('hurt');
          if (now - runtimeRef.current.lastDamageNotice > 1500) {
            runtimeRef.current.lastDamageNotice = now;
            runtime.notify('You are taking damage!', 'danger');
          }
        }
        if (group) {
          group.position.set(enemy.position.x, enemy.position.y, enemy.position.z);
          group.rotation.y = enemy.rotationY;
        }
      }

      // -------- AI race opponents --------
      for (const vehicle of vehicles) {
        const info = vehicle.object.aiVehicle;
        if (!info) continue;
        vehicle.angle += info.speed / Math.max(1, info.radius) * dt * (info.lapDirection ?? 1);
        const x = vehicle.object.position.x + Math.cos(vehicle.angle) * info.radius;
        const z = vehicle.object.position.z + Math.sin(vehicle.angle) * info.radius;
        const group = vehicleRefs.current.get(vehicle.id);
        if (group) {
          group.position.set(x, vehicle.object.position.y, z);
          group.rotation.y = -vehicle.angle + Math.PI / 2;
        }
      }

      // -------- shooting / melee --------
      const activeWeapon = runtime.weapons[runtime.weaponIndex];
      const wantsFire = input.fire;
      if (input.consumeReload()) {
        runtime.reload();
        playSfx('reload');
      }
      const weaponIndex = input.consumeWeaponSelect();
      if (weaponIndex !== null) runtime.selectWeapon(weaponIndex);
      if (wantsFire && runtime.status === 'playing' && combatGenre) {
        const interval = activeWeapon ? 1000 / Math.max(0.5, activeWeapon.fireRate) : 180;
        const shouldFire = activeWeapon?.auto ? now - runtimeRef.current.lastShot >= interval : input.consumeFire();
        if (shouldFire && now - runtimeRef.current.lastShot >= interval) {
          runtimeRef.current.lastShot = now;
          if (canShoot) {
            const shot = runtime.fireWeapon();
            if (shot) {
              playSfx('shoot');
              fireHitscan(enemies, shot.damage, runtime, socket);
            }
          } else {
            // Melee sweep for adventure/survival/horror-style games.
            meleeSweep(enemies, runtime, socket);
            playSfx('hit');
          }
        }
      }
      if (enemyObjects.length === 0 && runtime.objectiveKind === 'kills' && runtime.progress < runtime.target) {
        runtime.setProgress(runtime.target);
        runtime.win();
      }

      // -------- interaction proximity hint --------
      if (now - runtimeRef.current.lastHint > 240 && interactables.length) {
        runtimeRef.current.lastHint = now;
        let nearest: SceneObject | null = null;
        let best = 4.2;
        for (const object of interactables) {
          const distance = Math.hypot(playerState.x - object.position.x, playerState.y - object.position.y, playerState.z - object.position.z);
          if (distance < best) { best = distance; nearest = object; }
        }
        runtime.setHint(nearest ? `E / Interact · ${nearest.interact?.label ?? nearest.name}` : '');
      }

      // -------- audio footsteps --------
      if (playerState.grounded && playerState.speed > 2 && now - runtimeRef.current.lastStep > (playerState.speed > 7 ? 300 : 440)) {
        runtimeRef.current.lastStep = now;
        playSfx('footstep');
      }
    }

    if (runtime.status !== 'playing') {
      for (const group of enemyRefs.current.values()) group.visible = false;
    }
  });

  return (
    <>
      {enemies.map((enemy) => (
        <group
          key={enemy.id}
          ref={(node) => { if (node) enemyRefs.current.set(enemy.id, node); else enemyRefs.current.delete(enemy.id); }}
          position={[enemy.object.position.x, enemy.object.position.y, enemy.object.position.z]}
        >
          <Suspense fallback={null}><EnemyAvatar enemy={enemy} /></Suspense>
          <mesh ref={(node) => { if (node) barRefs.current.set(enemy.id, node); else barRefs.current.delete(enemy.id); }} position={[0, 2.15, 0]}>
            <planeGeometry args={[0.9, 0.09]} />
            <meshBasicMaterial color="#22c55e" depthTest={false} transparent opacity={0.9} />
          </mesh>
        </group>
      ))}
      {vehicles.map((vehicle) => (
        <group
          key={vehicle.id}
          ref={(node) => { if (node) vehicleRefs.current.set(vehicle.id, node); else vehicleRefs.current.delete(vehicle.id); }}
          position={[vehicle.object.position.x, vehicle.object.position.y, vehicle.object.position.z]}
        >
          <Suspense fallback={null}><KenneyModel assetId={vehicle.object.assetId ?? ''} /></Suspense>
        </group>
      ))}
    </>
  );
}

function fireHitscan(enemies: EnemyRuntime[], damage: number, runtime: ReturnType<typeof useGameRuntime.getState>, socket?: Socket | null) {
  const origin = new THREE.Vector3(playerState.x, playerState.y + 1.45, playerState.z);
  const cosPitch = Math.cos(playerState.pitch);
  const direction = new THREE.Vector3(
    -Math.sin(playerState.yaw) * cosPitch,
    Math.sin(playerState.pitch),
    -Math.cos(playerState.yaw) * cosPitch,
  ).normalize();
  let best: { enemy: EnemyRuntime; distance: number } | null = null;
  for (const enemy of enemies) {
    if (!enemy.alive) continue;
    const center = new THREE.Vector3(enemy.position.x, enemy.position.y + 1, enemy.position.z);
    const toEnemy = center.clone().sub(origin);
    const along = toEnemy.dot(direction);
    if (along < 0 || along > 70) continue;
    const closest = origin.clone().addScaledVector(direction, along);
    if (closest.distanceTo(center) > 1.35) continue;
    if (!best || along < best.distance) best = { enemy, distance: along };
  }
  if (!best) return;
  best.enemy.health -= damage;
  if (best.enemy.health <= 0) {
    best.enemy.alive = false;
    best.enemy.respawnAt = performance.now() + (best.enemy.object.enemy?.respawnSeconds ?? 6) * 1000;
    runtime.addKill();
    socket?.emit(SOCKET_EVENTS.EVENT, { type: 'combat', kind: 'kill' });
    if (runtime.objectiveKind === 'kills') runtime.addProgress(1);
    runtime.notify('Target eliminated +100', 'success');
    playSfx('hit');
    if (runtime.objectiveKind === 'kills' && runtime.progress >= runtime.target) {
      runtime.win();
      playSfx('win');
    }
  } else {
    runtime.notify(`${best.enemy.object.name} hit`, 'info');
  }
}

function meleeSweep(enemies: EnemyRuntime[], runtime: ReturnType<typeof useGameRuntime.getState>, socket?: Socket | null) {
  let hits = 0;
  for (const enemy of enemies) {
    if (!enemy.alive) continue;
    const distance = Math.hypot(playerState.x - enemy.position.x, playerState.z - enemy.position.z);
    if (distance > 2.8) continue;
    const forwardX = -Math.sin(playerState.yaw);
    const forwardZ = -Math.cos(playerState.yaw);
    const towardX = (enemy.position.x - playerState.x) / Math.max(0.001, distance);
    const towardZ = (enemy.position.z - playerState.z) / Math.max(0.001, distance);
    if (forwardX * towardX + forwardZ * towardZ < 0.25) continue;
    hits += 1;
    enemy.health -= 40;
    if (enemy.health <= 0) {
      enemy.alive = false;
      enemy.respawnAt = performance.now() + (enemy.object.enemy?.respawnSeconds ?? 7) * 1000;
      runtime.addKill();
      socket?.emit(SOCKET_EVENTS.EVENT, { type: 'combat', kind: 'kill' });
      if (runtime.objectiveKind === 'kills') runtime.addProgress(1);
      runtime.notify(`${enemy.object.name} defeated`, 'success');
    } else {
      runtime.notify(`${enemy.object.name} staggered`, 'info');
    }
  }
  if (!hits) runtime.notify('Swing missed', 'info');
  else if (runtime.objectiveKind === 'kills' && runtime.progress >= runtime.target) {
    runtime.win();
    playSfx('win');
  }
}

export { enemyHealthBar };

function EnemyAvatar({ enemy }: { enemy: EnemyRuntime }) {
  const [clip, setClip] = useState<'idle' | 'walk'>('idle');
  const current = useRef<'idle' | 'walk'>('idle');
  useFrame(() => {
    const next = enemy.chasing ? 'walk' : 'idle';
    if (next !== current.current) {
      current.current = next;
      setClip(next);
    }
  });
  return <KenneyModel assetId={enemy.object.assetId ?? ''} animation={clip} fitHeight={1.75} />;
}
