import { create } from 'zustand';

export type CameraPreference = 'auto' | 'first' | 'third';

export interface ControlSettings {
  sensitivity: number;
  invertY: boolean;
  joystickSize: number;
  controlOpacity: number;
  cameraPreference: CameraPreference;
  leftHanded: boolean;
  showControlHints: boolean;
  sfxEnabled: boolean;
  characterId: string;
}

const STORAGE_KEY = 'bloxer-control-settings-v1';

export const DEFAULT_CONTROLS: ControlSettings = {
  sensitivity: 1,
  invertY: false,
  joystickSize: 1,
  controlOpacity: 0.9,
  cameraPreference: 'auto',
  leftHanded: false,
  showControlHints: true,
  sfxEnabled: true,
  characterId: '',
};

function load(): ControlSettings {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Partial<ControlSettings> | null;
    if (!raw) return { ...DEFAULT_CONTROLS };
    return {
      sensitivity: typeof raw.sensitivity === 'number' ? Math.min(3, Math.max(0.2, raw.sensitivity)) : 1,
      invertY: Boolean(raw.invertY),
      joystickSize: typeof raw.joystickSize === 'number' ? Math.min(1.5, Math.max(0.7, raw.joystickSize)) : 1,
      controlOpacity: typeof raw.controlOpacity === 'number' ? Math.min(1, Math.max(0.35, raw.controlOpacity)) : 0.9,
      cameraPreference: raw.cameraPreference === 'first' || raw.cameraPreference === 'third' ? raw.cameraPreference : 'auto',
      leftHanded: Boolean(raw.leftHanded),
      showControlHints: raw.showControlHints !== false,
      sfxEnabled: raw.sfxEnabled !== false,
      characterId: typeof raw.characterId === 'string' ? raw.characterId : '',
    };
  } catch {
    return { ...DEFAULT_CONTROLS };
  }
}

interface ControlStore extends ControlSettings {
  update: (patch: Partial<ControlSettings>) => void;
  reset: () => void;
}

export const useControlStore = create<ControlStore>((set) => ({
  ...load(),
  update: (patch) => set((state) => {
    const next = { ...state, ...patch };
    const settings: ControlSettings = {
      sensitivity: next.sensitivity,
      invertY: next.invertY,
      joystickSize: next.joystickSize,
      controlOpacity: next.controlOpacity,
      cameraPreference: next.cameraPreference,
      leftHanded: next.leftHanded,
      showControlHints: next.showControlHints,
      sfxEnabled: next.sfxEnabled,
      characterId: next.characterId,
    };
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(settings)); } catch { /* ignore */ }
    return patch;
  }),
  reset: () => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(DEFAULT_CONTROLS)); } catch { /* ignore */ }
    set({ ...DEFAULT_CONTROLS });
  },
}));

/** Non-reactive read for the render loop. */
export function getControlSettings(): ControlSettings {
  const state = useControlStore.getState();
  return {
    sensitivity: state.sensitivity,
    invertY: state.invertY,
    joystickSize: state.joystickSize,
    controlOpacity: state.controlOpacity,
    cameraPreference: state.cameraPreference,
    leftHanded: state.leftHanded,
    showControlHints: state.showControlHints,
    sfxEnabled: state.sfxEnabled,
    characterId: state.characterId,
  };
}
