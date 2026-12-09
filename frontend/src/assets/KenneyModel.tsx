import { Component, useEffect, useMemo, type ReactNode } from 'react';
import { useGLTF, useAnimations } from '@react-three/drei';
import { SkeletonUtils } from 'three-stdlib';
import type { Group } from 'three';
import { KENNEY_ASSETS } from '@bloxer/shared';

const registry = new Map(KENNEY_ASSETS.map((asset) => [asset.id, asset]));

/** Loads one indexed Kenney model on demand; drei caches the source GLTF while each object gets an independent skeleton-safe clone. */
export function KenneyModel({ assetId }: { assetId: string }) {
  const asset = registry.get(assetId);
  if (!asset) return null;
  return <ModelBoundary key={asset.id}><LoadedKenneyModel url={asset.url} animated={asset.type === 'character'} /></ModelBoundary>;
}

class ModelBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    return this.state.failed ? <mesh castShadow><boxGeometry args={[1, 1, 1]} /><meshStandardMaterial color="#d45c63" /></mesh> : this.props.children;
  }
}

function LoadedKenneyModel({ url, animated }: { url: string; animated: boolean }) {
  const gltf = useGLTF(url);
  const scene = useMemo(() => SkeletonUtils.clone(gltf.scene) as Group, [gltf.scene]);
  const { actions, names } = useAnimations(gltf.animations, scene);
  useEffect(() => {
    scene.traverse((node) => {
      if ('isMesh' in node && node.isMesh) { node.castShadow = true; node.receiveShadow = true; }
    });
    if (animated && names.length) actions[names[0]]?.reset().fadeIn(0.15).play();
    return () => { for (const action of Object.values(actions)) action?.stop(); };
  }, [scene, animated, actions, names]);
  return <primitive object={scene} />;
}
