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
  setCheckpoint: (checkpoint) => set({ checkpoint }),
  setRespawn: (respawn) => set({ respawn }),
  consumeRespawn: () => {
    const respawn = get().respawn;
    if (respawn) set({ respawn: null });
    return respawn;
  },
  reset: () => set({ moveX: 0, moveY: 0, lookX: 0, lookY: 0, jump: false, interact: false, sprint: false, checkpoint: null, respawn: null }),
}));
