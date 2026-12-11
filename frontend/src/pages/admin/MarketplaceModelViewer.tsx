import { Suspense, useMemo } from 'react';
import { Canvas } from '@react-three/fiber';
import { OrbitControls, useGLTF } from '@react-three/drei';
import { SkeletonUtils } from 'three-stdlib';
import * as THREE from 'three';

export default function MarketplaceModelViewer({ url }: { url: string }) {
  return <div className="h-64 overflow-hidden rounded-xl bg-white/[.03]">
    <Canvas camera={{ position: [1.8, 1.5, 2.4], fov: 42 }} dpr={[1, 1.5]}>
      <color attach="background" args={['#20242b']} /><ambientLight intensity={1.5} /><directionalLight position={[3, 5, 4]} intensity={2} />
      <Suspense fallback={null}><ReviewModel url={url} /></Suspense>
      <OrbitControls enablePan={false} />
    </Canvas>
  </div>;
}

function ReviewModel({ url }: { url: string }) {
  const { scene } = useGLTF(url);
  const model = useMemo(() => {
    const clone = SkeletonUtils.clone(scene);
    const bounds = new THREE.Box3().setFromObject(clone);
    const size = bounds.getSize(new THREE.Vector3());
    const center = bounds.getCenter(new THREE.Vector3());
    const max = Math.max(size.x, size.y, size.z);
    const scale = max > 0.0001 ? 1.2 / max : 1;
    clone.scale.setScalar(scale);
    clone.position.set(-center.x * scale, -center.y * scale, -center.z * scale);
    clone.traverse((node) => { if ('isMesh' in node && node.isMesh) { node.castShadow = true; node.receiveShadow = true; } });
    return clone;
  }, [scene]);
  return <primitive object={model} />;
}
