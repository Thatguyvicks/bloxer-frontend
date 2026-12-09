import { Component, useEffect, useMemo, useRef, type ReactNode } from 'react';
import { useGLTF, useAnimations } from '@react-three/drei';
import { SkeletonUtils } from 'three-stdlib';
import * as THREE from 'three';
import type { Group } from 'three';
import { KENNEY_ASSETS } from '@bloxer/shared';

const registry = new Map(KENNEY_ASSETS.map((asset) => [asset.id, asset]));

/** Kenney clip names used by the mini character pack. */
const CLIP_ALIASES: Record<string, string[]> = {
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
}: {
  assetId: string;
  animation?: string;
  fitHeight?: number;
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
}: {
  url: string;
  animated: boolean;
  animation?: string;
  fitHeight?: number;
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
    return clone;
  }, [gltf.scene, fitHeight]);
  const { actions, names } = useAnimations(gltf.animations, scene);
  const currentAction = useRef<THREE.AnimationAction | null>(null);
  const actionsRef = useRef(actions);
  actionsRef.current = actions;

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

  return <primitive object={scene} />;
}
