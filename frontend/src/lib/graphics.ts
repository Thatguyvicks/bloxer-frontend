export const GRAPHICS_QUALITIES = ['auto', 'low', 'medium', 'high', 'ultra'] as const;
export type GraphicsQuality = (typeof GRAPHICS_QUALITIES)[number];

const STORAGE_KEY = 'bloxer-graphics-quality-v1';

export function getGraphicsPreference(): GraphicsQuality {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    return GRAPHICS_QUALITIES.includes(value as GraphicsQuality) ? value as GraphicsQuality : 'auto';
  } catch {
    return 'auto';
  }
}

export function setGraphicsPreference(value: GraphicsQuality) {
  try { localStorage.setItem(STORAGE_KEY, value); } catch { /* Device storage may be unavailable. */ }
  window.dispatchEvent(new CustomEvent('bloxer:graphics-quality', { detail: value }));
}

export function resolveGraphicsQuality(preference = getGraphicsPreference()): Exclude<GraphicsQuality, 'auto'> {
  if (preference !== 'auto') return preference;
  const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  const cores = navigator.hardwareConcurrency || 4;
  const memory = nav.deviceMemory;
  const touchDevice = navigator.maxTouchPoints > 0;
  if (nav.connection?.saveData || (memory !== undefined && memory <= 4) || cores <= 4 || (touchDevice && innerWidth < 900)) return 'low';
  if ((memory !== undefined && memory >= 8) && cores >= 8 && !touchDevice) return 'high';
  return 'medium';
}

export function getGraphicsProfile(preference = getGraphicsPreference()) {
  const quality = resolveGraphicsQuality(preference);
  switch (quality) {
    case 'low': return { quality, dpr: [0.75, 1] as [number, number], antialias: false, shadows: false, shadowMapSize: 512 };
    case 'medium': return { quality, dpr: [1, 1.25] as [number, number], antialias: false, shadows: true, shadowMapSize: 1024 };
    case 'high': return { quality, dpr: [1, 1.5] as [number, number], antialias: true, shadows: true, shadowMapSize: 2048 };
    case 'ultra': return { quality, dpr: [1, 2] as [number, number], antialias: true, shadows: true, shadowMapSize: 4096 };
  }
}
