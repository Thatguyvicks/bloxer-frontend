import { Suspense } from 'react';
import { Canvas } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import type { AvatarConfig } from '@bloxer/shared';
import { KenneyModel } from '../assets/KenneyModel';

export function AvatarPreview({ avatar, className = '' }: { avatar: AvatarConfig; className?: string }) {
  return (
    <div className={`overflow-hidden ${className}`}>
      <Canvas camera={{ position: [0, 1.4, 3.4], fov: 34 }} dpr={[1, 1.5]}>
        <color attach="background" args={['#f3f4f6']} />
        <ambientLight intensity={1.7} />
        <directionalLight position={[3, 5, 4]} intensity={2.2} castShadow />
        <Suspense fallback={null}>
          <KenneyModel assetId={avatar.characterAssetId} fitHeight={1.75} animation="idle" appearance={avatar} />
        </Suspense>
        <OrbitControls target={[0, 0.9, 0]} enablePan={false} minDistance={2.3} maxDistance={5.5} />
      </Canvas>
    </div>
  );
}
