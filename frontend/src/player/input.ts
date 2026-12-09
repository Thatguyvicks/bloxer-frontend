import { create } from 'zustand';
import type { Vec3 } from '@bloxer/shared';

interface PlayerInputState {
  moveX: number;
  moveY: number;
  lookX: number;
  lookY: number;
  jump: boolean;
  interact: boolean;
  sprint: boolean;
  crouch: boolean;
  aim: boolean;
  fire: boolean;
  reload: boolean;
  throttle: number;
  brake: boolean;
  handbrake: boolean;
  cameraToggle: boolean;
  weaponSelect: number | null;
  checkpoint: Vec3 | null;
  respawn: Vec3 | null;
  setMove: (x: number, y: number) => void;
  addLook: (x: number, y: number) => void;
  consumeLook: () => { x: number; y: number };
  setJump: (jump: boolean) => void;
  consumeJump: () => boolean;
  setInteract: (interact: boolean) => void;
  consumeInteract: () => boolean;
  setSprint: (sprint: boolean) => void;
  setCrouch: (crouch: boolean) => void;
  setAim: (aim: boolean) => void;
  setFire: (fire: boolean) => void;
  consumeFire: () => boolean;
  setReload: (reload: boolean) => void;
  consumeReload: () => boolean;
  setThrottle: (throttle: number) => void;
  setBrake: (brake: boolean) => void;
  setHandbrake: (handbrake: boolean) => void;
  toggleCamera: () => void;
  consumeCameraToggle: () => boolean;
  selectWeapon: (index: number) => void;
  consumeWeaponSelect: () => number | null;
  setCheckpoint: (position: Vec3) => void;
  setRespawn: (position: Vec3) => void;
  consumeRespawn: () => Vec3 | null;
  reset: () => void;
}

export const usePlayerInput = create<PlayerInputState>((set, get) => ({
  moveX: 0,
  moveY: 0,
  lookX: 0,
  lookY: 0,
  jump: false,
  interact: false,
  sprint: false,
  crouch: false,
  aim: false,
  fire: false,
  reload: false,
  throttle: 0,
  brake: false,
  handbrake: false,
  cameraToggle: false,
  weaponSelect: null,
  checkpoint: null,
  respawn: null,
  setMove: (moveX, moveY) => set({ moveX, moveY }),
  addLook: (x, y) => set((state) => ({ lookX: state.lookX + x, lookY: state.lookY + y })),
  consumeLook: () => {
    const { lookX, lookY } = get();
    if (lookX !== 0 || lookY !== 0) set({ lookX: 0, lookY: 0 });
    return { x: lookX, y: lookY };
  },
  setJump: (jump) => set({ jump }),
  consumeJump: () => {
    const jump = get().jump;
    if (jump) set({ jump: false });
    return jump;
  },
  setInteract: (interact) => set({ interact }),
  consumeInteract: () => {
    const interact = get().interact;
    if (interact) set({ interact: false });
    return interact;
  },
  setSprint: (sprint) => set({ sprint }),
  setCrouch: (crouch) => set({ crouch }),
  setAim: (aim) => set({ aim }),
  setFire: (fire) => set({ fire }),
  consumeFire: () => {
    const fire = get().fire;
    if (fire) set({ fire: false });
    return fire;
  },
  setReload: (reload) => set({ reload }),
  consumeReload: () => {
    const reload = get().reload;
    if (reload) set({ reload: false });
    return reload;
  },
  setThrottle: (throttle) => set({ throttle: Math.max(-1, Math.min(1, throttle)) }),
  setBrake: (brake) => set({ brake }),
  setHandbrake: (handbrake) => set({ handbrake }),
  toggleCamera: () => set((state) => ({ cameraToggle: !state.cameraToggle })),
  consumeCameraToggle: () => {
    const toggle = get().cameraToggle;
    if (toggle) set({ cameraToggle: false });
    return toggle;
  },
  selectWeapon: (index) => set({ weaponSelect: index }),
  consumeWeaponSelect: () => {
    const index = get().weaponSelect;
    if (index !== null) set({ weaponSelect: null });
    return index;
  },
  setCheckpoint: (checkpoint) => set({ checkpoint }),
  setRespawn: (respawn) => set({ respawn }),
  consumeRespawn: () => {
    const respawn = get().respawn;
    if (respawn) set({ respawn: null });
    return respawn;
  },
  reset: () => set({
    moveX: 0, moveY: 0, lookX: 0, lookY: 0, jump: false, interact: false, sprint: false,
    crouch: false, aim: false, fire: false, reload: false, throttle: 0, brake: false,
    handbrake: false, cameraToggle: false, weaponSelect: null, checkpoint: null, respawn: null,
  }),
}));
