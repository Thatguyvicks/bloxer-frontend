import { Component, useEffect, useMemo, useRef, type ReactNode } from 'react';
import { useGLTF, useAnimations } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { SkeletonUtils } from 'three-stdlib';
import * as THREE from 'three';
import type { Group } from 'three';
import { KENNEY_ASSETS } from '@bloxer/shared';
import type { AvatarAccessory, AvatarConfig } from '@bloxer/shared';

const registry = new Map(KENNEY_ASSETS.map((asset) => [asset.id, asset]));

/** Kenney clip names used by the mini character pack. */
const CLIP_ALIASES: Record<string, string[]> = {
  wave: ['wave', 'waving', 'hello'],
  dance: ['dance', 'dancing'],
  laugh: ['laugh', 'laughing'],
  clap: ['clap', 'clapping'],
  cheer: ['cheer', 'celebrate'],
  sit: ['sit', 'sitting'],
  point: ['point', 'pointing'],
  celebrate: ['celebrate', 'cheer', 'dance'],
  greet: ['wave', 'hello'],
  victory: ['victory', 'cheer', 'celebrate'],
  run: ['sprint', 'run', 'walk'],
  sprint: ['sprint', 'run', 'walk'],
  walk: ['walk', 'run'],
  jump: ['jump', 'fall'],
  fall: ['fall', 'jump'],
  crouch: ['crouch', 'sit'],
  attack: ['attack-melee-right', 'attack-kick-right', 'holding-right-shoot', 'walk'],
  die: ['die', 'fall'],
  idle: ['idle', 'static'],
};

function pickClip(actions: Record<string, THREE.AnimationAction | null>, names: string[], requested?: string) {
  const candidates = requested
    ? [...(CLIP_ALIASES[requested] ?? [requested]), requested]
    : [];
  for (const name of candidates) {
    const action = actions[name];
    if (action) return action;
  }
  for (const name of ['idle', 'static', ...names]) {
    const action = actions[name];
    if (action) return action;
  }
  return null;
}

/**
 * Loads one indexed Kenney model on demand; drei caches the source GLTF while
 * each object gets an independent skeleton-safe clone.
 *
 * `animation` selects a clip by (fuzzy) name. `fitHeight` normalises the model
 * to a real-world height and puts its feet on y=0, which keeps characters from
 * floating or sinking on uneven scenes.
 */
export function KenneyModel({
  assetId,
  animation,
  fitHeight,
  appearance,
}: {
  assetId: string;
  animation?: string;
  fitHeight?: number;
  appearance?: AvatarConfig;
}) {
  const asset = registry.get(assetId);
  if (!asset) return null;
  return (
    <ModelBoundary key={asset.id}>
      <LoadedKenneyModel
        url={asset.url}
        animated={asset.type === 'character'}
        animation={animation}
        fitHeight={fitHeight}
        appearance={appearance}
      />
    </ModelBoundary>
  );
}

class ModelBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    return this.state.failed ? <mesh castShadow><boxGeometry args={[1, 1, 1]} /><meshStandardMaterial color="#d45c63" /></mesh> : this.props.children;
  }
}

function LoadedKenneyModel({
  url,
  animated,
  animation,
  fitHeight,
  appearance,
}: {
  url: string;
  animated: boolean;
  animation?: string;
  fitHeight?: number;
  appearance?: AvatarConfig;
}) {
  const gltf = useGLTF(url);
  const scene = useMemo(() => {
    const clone = SkeletonUtils.clone(gltf.scene) as Group;
    if (fitHeight && fitHeight > 0) {
      const box = new THREE.Box3().setFromObject(clone);
      const size = new THREE.Vector3();
      box.getSize(size);
      if (size.y > 0.001) {
        clone.scale.multiplyScalar(fitHeight / size.y);
        const fitted = new THREE.Box3().setFromObject(clone);
        clone.position.y -= fitted.min.y;
      }
    }
    if (appearance) {
      clone.traverse((node) => {
        if (!('isMesh' in node) || !node.isMesh) return;
        const mesh = node as THREE.Mesh;
        const applyAppearance = (material: THREE.Material) => {
          const copy = material.clone();
          if ('color' in copy && copy.color instanceof THREE.Color) {
            const label = mesh.name.toLowerCase();
            // Kenney Mini Characters use a shared texture atlas and separate
            // body/head meshes; tint each part independently per avatar clone.
            if (/skin|flesh|face|head/.test(label)) copy.color.set(appearance.skinColor);
            else if (/shirt|cloth|outfit|jacket|pants|trouser|dress|uniform|top|body|torso/.test(label)) copy.color.set(appearance.outfitColor);
          }
          return copy;
        };
        mesh.material = Array.isArray(mesh.material) ? mesh.material.map(applyAppearance) : applyAppearance(mesh.material);
      });
    }
    return clone;
  }, [gltf.scene, fitHeight, appearance?.skinColor, appearance?.outfitColor]);
  const { actions, names } = useAnimations(gltf.animations, scene);
  const currentAction = useRef<THREE.AnimationAction | null>(null);
  const emoteStartedAt = useRef(0);
  const activeEmote = useRef<string | null>(null);
  const emoteJoints = useMemo(() => {
    const find = (part: string) => scene.getObjectByName(`arm-${part}`) ?? scene.getObjectByName(`Arm-${part}`);
    const joints = { left: find('left'), right: find('right'), head: scene.getObjectByName('head'), torso: scene.getObjectByName('torso') };
    return Object.fromEntries(Object.entries(joints).flatMap(([name, object]) => object ? [[name, { object, rest: object.rotation.clone() }]] : [])) as Record<string, { object: THREE.Object3D; rest: THREE.Euler }>;
  }, [scene]);
  const actionsRef = useRef(actions);
  actionsRef.current = actions;

  useFrame((state) => {
    const emote = animation && ['wave', 'dance', 'laugh', 'clap', 'cheer', 'point', 'celebrate', 'greet', 'victory'].includes(animation) ? animation : null;
    if (!emote) { activeEmote.current = null; return; }
    if (activeEmote.current !== emote) { activeEmote.current = emote; emoteStartedAt.current = state.clock.elapsedTime; }
    const t = state.clock.elapsedTime - emoteStartedAt.current;
    const sway = Math.sin(t * 7.5);
    for (const { object, rest } of Object.values(emoteJoints)) object.rotation.copy(rest);
    const left = emoteJoints.left?.object;
    const right = emoteJoints.right?.object;
    const head = emoteJoints.head?.object;
    const torso = emoteJoints.torso?.object;
    if (emote === 'wave' || emote === 'greet') {
      if (left) { left.rotation.z -= 1.8; left.rotation.x += sway * 0.38; }
    } else if (emote === 'dance') {
      if (left) left.rotation.z -= 1.1 + Math.sin(t * 5) * 0.45;
      if (right) right.rotation.z += 1.1 + Math.sin(t * 5 + Math.PI) * 0.45;
      if (torso) torso.rotation.y += Math.sin(t * 3.5) * 0.38;
    } else if (emote === 'laugh') {
      if (head) head.rotation.x += Math.sin(t * 12) * 0.22;
      if (torso) torso.rotation.x += Math.abs(Math.sin(t * 12)) * 0.16;
    } else if (emote === 'clap') {
      if (left) { left.rotation.z -= 0.9; left.rotation.x += Math.sin(t * 12) * 0.45; }
      if (right) { right.rotation.z += 0.9; right.rotation.x -= Math.sin(t * 12) * 0.45; }
    } else if (emote === 'point') {
      if (right) right.rotation.z += 1.35;
    } else if (emote === 'cheer' || emote === 'celebrate' || emote === 'victory') {
      if (left) { left.rotation.z -= 2.5; left.rotation.x += sway * 0.15; }
      if (right) { right.rotation.z += 2.5; right.rotation.x -= sway * 0.15; }
    }
  });

  useEffect(() => {
    scene.traverse((node) => {
      if ('isMesh' in node && node.isMesh) { node.castShadow = true; node.receiveShadow = true; }
    });
    return () => {
      for (const action of Object.values(actionsRef.current)) action?.stop();
      currentAction.current = null;
    };
  }, [scene]);

  useEffect(() => {
    if (!animated) return;
    const next = pickClip(actions, names, animation);
    if (!next) return;
    if (currentAction.current === next) return;
    currentAction.current?.fadeOut(0.15);
    next.reset().fadeIn(0.15).play();
    currentAction.current = next;
  }, [actions, names, animated, animation]);

  return (
    <group>
      <primitive object={scene} />
      {appearance?.accessories?.map((accessory) => <AccessoryAttachment key={accessory.listingId} accessory={accessory} />)}
    </group>
  );
}

/** Loads an owned, moderator-approved GLB and scales it into a standard avatar attachment slot. */
function AccessoryAttachment({ accessory }: { accessory: AvatarAccessory }) {
  return <AccessoryBoundary key={accessory.assetUrl}>
    <LoadedAccessory accessory={accessory} />
  </AccessoryBoundary>;
}

class AccessoryBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? null : this.props.children; }
}

function LoadedAccessory({ accessory }: { accessory: AvatarAccessory }) {
  const gltf = useGLTF(accessory.assetUrl);
  const model = useMemo(() => {
    const clone = SkeletonUtils.clone(gltf.scene) as Group;
    const bounds = new THREE.Box3().setFromObject(clone);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    bounds.getSize(size);
    bounds.getCenter(center);
    const slotSize = accessory.slot === 'eyewear' ? 0.19 : accessory.slot === 'face' ? 0.24 : 0.58;
    const longest = Math.max(size.x, size.y, size.z);
    if (longest > 0.0001) clone.scale.setScalar(slotSize / longest);
    clone.position.set(-center.x * (slotSize / (longest || 1)), -center.y * (slotSize / (longest || 1)), -center.z * (slotSize / (longest || 1)));
    return clone;
  }, [gltf.scene, accessory.slot]);
  const position: [number, number, number] = accessory.slot === 'eyewear'
    ? [0, 1.48, 0.17]
    : accessory.slot === 'face' ? [0, 1.37, 0.18] : [0, 1.18, -0.2];
  return <group position={position}>
    <primitive object={model} />
  </group>;
}
