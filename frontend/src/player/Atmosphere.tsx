import { useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { WorldSettings } from '@bloxer/shared';
import type { GraphicsQuality } from '../lib/graphics';

type Quality = Exclude<GraphicsQuality, 'auto'>;

function WeatherParticles({ weather, quality }: { weather: NonNullable<WorldSettings['weather']>; quality: Quality }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const { camera } = useThree();
  const count = quality === 'low' ? 90 : quality === 'medium' ? 220 : quality === 'high' ? 420 : 700;
  const flakes = weather === 'snow';
  const particles = useMemo(() => Array.from({ length: count }, (_, i) => ({
    x: Math.sin(i * 127.1) * 18,
    y: (i * 17.37) % 28,
    z: Math.cos(i * 311.7) * 18,
    speed: flakes ? 1.2 + (i % 9) * 0.16 : (weather === 'storm' ? 22 : 15) + (i % 11),
    drift: Math.sin(i * 57.3) * (flakes ? 0.8 : 0.12),
  })), [count, flakes, weather]);
  const dummy = useMemo(() => new THREE.Object3D(), []);

  useFrame((_, delta) => {
    const instance = mesh.current;
    if (!instance) return;
    const dt = Math.min(delta, 0.05);
    particles.forEach((particle, index) => {
      particle.y -= particle.speed * dt;
      particle.x += particle.drift * dt;
      if (particle.y < -4) {
        particle.y = 24 + (index % 7);
        particle.x = Math.sin(index * 127.1 + performance.now() * 0.0002) * 18;
        particle.z = Math.cos(index * 311.7) * 18;
      }
      dummy.position.set(camera.position.x + particle.x, camera.position.y + particle.y, camera.position.z + particle.z);
      dummy.rotation.set(0, 0, flakes ? Math.sin(index + performance.now() * 0.0004) * 0.35 : 0.08);
      const size = flakes ? 0.7 + (index % 4) * 0.15 : 1;
      dummy.scale.set(size, size, size);
      dummy.updateMatrix();
      instance.setMatrixAt(index, dummy.matrix);
    });
    instance.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, count]} frustumCulled={false}>
      {flakes ? <sphereGeometry args={[0.055, 6, 5]} /> : <cylinderGeometry args={[0.008, 0.008, 0.32, 4]} />}
      <meshBasicMaterial color={flakes ? '#e8f4ff' : '#a9c5ef'} transparent opacity={flakes ? 0.78 : 0.55} />
    </instancedMesh>
  );
}

export function WorldAtmosphere({ world, quality = 'medium' }: { world: WorldSettings; quality?: Quality }) {
  const sun = useRef<THREE.DirectionalLight>(null);
  const ambient = useRef<THREE.AmbientLight>(null);
  const hemisphere = useRef<THREE.HemisphereLight>(null);
  const { scene } = useThree();
  const baseSky = useMemo(() => new THREE.Color(world.skyColor), [world.skyColor]);
  const nightSky = useMemo(() => new THREE.Color('#080d1d'), []);
  const dawnSky = useMemo(() => new THREE.Color('#de875c'), []);
  const dayColor = useMemo(() => new THREE.Color('#fff4df'), []);
  const skyScratch = useMemo(() => new THREE.Color(), []);
  const fogTarget = useMemo(() => new THREE.Color(), []);
  const startHour = world.timeOfDay ?? 12;

  useFrame((state) => {
    const hour = world.dayNightCycle ? (startHour + state.clock.elapsedTime / 120) % 24 : startHour;
    const angle = (hour / 24) * Math.PI * 2 - Math.PI / 2;
    const elevation = Math.sin(angle);
    const daylight = THREE.MathUtils.clamp((elevation + 0.14) / 0.84, 0.08, 1);
    if (sun.current) {
      if (world.dayNightCycle) sun.current.position.set(Math.cos(angle) * 34, Math.max(1.5, elevation * 38), 18);
      else sun.current.position.set(world.sunPosition.x, world.sunPosition.y, world.sunPosition.z);
      sun.current.intensity = world.sunLight * daylight;
      sun.current.color.copy(dawnSky).lerp(dayColor, daylight);
    }
    if (ambient.current) ambient.current.intensity = world.ambientLight * (0.55 + daylight * 0.45);
    if (hemisphere.current) hemisphere.current.intensity = 0.24 + daylight * 0.36;
    const sky = skyScratch.copy(nightSky).lerp(baseSky, 0.35 + daylight * 0.65);
    if (daylight > 0.25) sky.lerp(dawnSky, (1 - daylight) * 0.38);
    const background = scene.background;
    if (background instanceof THREE.Color) background.copy(sky);
    if (scene.fog instanceof THREE.Fog) {
      fogTarget.set(world.fogColor).lerp(nightSky, (1 - daylight) * 0.48);
      scene.fog.color.copy(fogTarget);
    }
  });

  return (
    <>
      <ambientLight ref={ambient} intensity={world.ambientLight} />
      <directionalLight
        ref={sun}
        position={[world.sunPosition.x, world.sunPosition.y, world.sunPosition.z]}
        intensity={world.sunLight}
        castShadow
        shadow-mapSize-width={quality === 'ultra' ? 4096 : quality === 'high' ? 2048 : 1024}
        shadow-mapSize-height={quality === 'ultra' ? 4096 : quality === 'high' ? 2048 : 1024}
        shadow-camera-left={-80}
        shadow-camera-right={80}
        shadow-camera-top={80}
        shadow-camera-bottom={-80}
      />
      <hemisphereLight ref={hemisphere} args={[world.skyColor, '#14141f', 0.5]} />
      {(world.weather === 'rain' || world.weather === 'snow' || world.weather === 'storm') && <WeatherParticles weather={world.weather} quality={quality} />}
    </>
  );
}
