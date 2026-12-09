import { create } from 'zustand';
import type { GameplayConfig, GameGenre } from '@bloxer/shared';
import { GENRES, defaultGameplay, type ControlLayout } from './gameplay';

export type GameStatus = 'intro' | 'playing' | 'paused' | 'won' | 'lost' | 'dead';

export interface WeaponState {
  name: string;
  damage: number;
  fireRate: number;
  magSize: number;
  ammo: number;
  reserve: number;
  auto: boolean;
}

export interface RuntimeState {
  genre: GameGenre;
  layout: ControlLayout;
  status: GameStatus;
  objectiveLabel: string;
  objectiveKind: GameplayConfig['objective']['kind'];
  progress: number;
  target: number;
  health: number;
  maxHealth: number;
  weapons: WeaponState[];
  weaponIndex: number;
  score: number;
  coins: number;
  kills: number;
  deaths: number;
  timeLeft: number | null;
  timeLimit: number | null;
  elapsed: number;
  lap: number;
  laps: number;
  speed: number;
  hint: string;
  notice: { text: string; tone: 'info' | 'success' | 'danger'; at: number } | null;
  resources: Record<string, number>;
  upgrades: string[];
  inventory: string[];
  tasksDone: number;
  buildProgress: number;
  configure: (config: GameplayConfig, initial?: { score?: number; coins?: number }) => void;
  setStatus: (status: GameStatus) => void;
  setProgress: (value: number) => void;
  addProgress: (amount?: number) => void;
  damage: (amount: number) => void;
  heal: (amount: number) => void;
  addCoins: (amount: number) => boolean;
  addScore: (amount: number) => void;
  addKill: () => void;
  addDeath: () => void;
  setTime: (elapsed: number) => void;
  setLap: (lap: number) => void;
  setSpeed: (speed: number) => void;
  setHint: (hint: string) => void;
  notify: (text: string, tone?: 'info' | 'success' | 'danger') => void;
  fireWeapon: () => WeaponState | null;
  reload: () => void;
  refillAmmo: (amount?: number) => void;
  selectWeapon: (index: number) => void;
  addResource: (name: string, amount?: number) => void;
  addUpgrade: (name: string, cost?: number) => boolean;
  addTask: () => void;
  addBuild: () => void;
  addInventory: (item: string) => void;
  resetRound: () => void;
  win: () => void;
  lose: (reason?: string) => void;
}

const initialWeapons: WeaponState[] = [
  { name: 'Rifle', damage: 24, fireRate: 7, magSize: 30, ammo: 30, reserve: 90, auto: true },
  { name: 'Pistol', damage: 34, fireRate: 3, magSize: 12, ammo: 12, reserve: 48, auto: false },
  { name: 'SMG', damage: 14, fireRate: 12, magSize: 45, ammo: 45, reserve: 135, auto: true },
];

function makeWeapons(config: GameplayConfig): WeaponState[] {
  if (!config.weapons?.length) return initialWeapons.map((weapon) => ({ ...weapon }));
  return config.weapons.map((weapon, index) => {
    const reserve = Math.max(weapon.ammo * 3, weapon.ammo);
    return {
      name: weapon.name,
      damage: weapon.damage,
      fireRate: weapon.fireRate,
      magSize: Math.max(1, weapon.ammo || 12),
      ammo: weapon.ammo || (index === 0 ? config.startAmmo ?? 30 : 12),
      reserve,
      auto: weapon.auto,
    };
  });
}

const fallback = defaultGameplay(undefined, 'adventure');

export const useGameRuntime = create<RuntimeState>((set, get) => ({
  genre: fallback.genre,
  layout: GENRES[fallback.genre].layout,
  status: 'intro',
  objectiveLabel: fallback.objective.label,
  objectiveKind: fallback.objective.kind,
  progress: 0,
  target: fallback.objective.target,
  health: 100,
  maxHealth: 100,
  weapons: makeWeapons(fallback),
  weaponIndex: 0,
  score: 0,
  coins: 0,
  kills: 0,
  deaths: 0,
  timeLeft: null,
  timeLimit: null,
  elapsed: 0,
  lap: 1,
  laps: fallback.objective.laps ?? 1,
  speed: 0,
  hint: '',
  notice: null,
  resources: {},
  upgrades: [],
  inventory: [],
  tasksDone: 0,
  buildProgress: 0,

  configure: (config, initial) => set({
    genre: config.genre,
    layout: GENRES[config.genre].layout,
    status: 'intro',
    objectiveLabel: config.objective.label,
    objectiveKind: config.objective.kind,
    progress: 0,
    target: Math.max(1, config.objective.target),
    health: config.startHealth ?? 100,
    maxHealth: config.startHealth ?? 100,
    weapons: makeWeapons(config),
    weaponIndex: 0,
    score: initial?.score ?? 0,
    coins: initial?.coins ?? 0,
    kills: 0,
    deaths: 0,
    timeLeft: config.objective.timeLimit ?? null,
    timeLimit: config.objective.timeLimit ?? null,
    elapsed: 0,
    lap: 1,
    laps: config.objective.laps ?? 1,
    speed: 0,
    hint: '',
    notice: null,
    resources: {},
    upgrades: [],
    inventory: [],
    tasksDone: 0,
    buildProgress: 0,
  }),
  setStatus: (status) => set({ status }),
  setProgress: (value) => set((state) => ({ progress: Math.max(0, Math.min(state.target, value)) })),
  addProgress: (amount = 1) => set((state) => {
    const progress = Math.max(0, Math.min(state.target, state.progress + amount));
    return { progress };
  }),
  damage: (amount) => set((state) => {
    if (state.status !== 'playing') return {};
    const health = Math.max(0, state.health - Math.max(0, amount));
    return { health, ...(health <= 0 ? { status: 'dead' as GameStatus } : {}) };
  }),
  heal: (amount) => set((state) => ({ health: Math.max(0, Math.min(state.maxHealth, state.health + amount)) })),
  addCoins: (amount) => {
    const state = get();
    if (amount < 0 && state.coins + amount < 0) return false;
    set({ coins: Math.max(0, state.coins + amount) });
    return true;
  },
  addScore: (amount) => set((state) => ({ score: Math.max(0, state.score + amount) })),
  addKill: () => set((state) => ({ kills: state.kills + 1, score: state.score + 100 })),
  addDeath: () => set((state) => ({ deaths: state.deaths + 1 })),
  setTime: (elapsed) => set((state) => ({ elapsed, timeLeft: state.timeLimit === null ? null : Math.max(0, state.timeLimit - elapsed) })),
  setLap: (lap) => set((state) => ({ lap: Math.max(1, Math.min(state.laps, lap)) })),
  setSpeed: (speed) => set({ speed }),
  setHint: (hint) => set({ hint }),
  notify: (text, tone = 'info') => set({ notice: { text, tone, at: Date.now() } }),
  fireWeapon: () => {
    const state = get();
    const weapon = state.weapons[state.weaponIndex];
    if (!weapon || state.status !== 'playing') return null;
    if (weapon.ammo <= 0) {
      get().notify('Reload required', 'danger');
      return null;
    }
    const weapons = state.weapons.map((item, index) =>
      index === state.weaponIndex ? { ...item, ammo: item.ammo - 1 } : item,
    );
    set({ weapons });
    return weapon;
  },
  reload: () => set((state) => {
    const weapon = state.weapons[state.weaponIndex];
    if (!weapon || weapon.ammo >= weapon.magSize || weapon.reserve <= 0) return {};
    const needed = weapon.magSize - weapon.ammo;
    const moved = Math.min(needed, weapon.reserve);
    const weapons = state.weapons.map((item, index) =>
      index === state.weaponIndex ? { ...item, ammo: item.ammo + moved, reserve: item.reserve - moved } : item,
    );
    return { weapons };
  }),
  refillAmmo: (amount = 60) => set((state) => ({
    weapons: state.weapons.map((weapon) => ({ ...weapon, reserve: Math.min(weapon.magSize * 6, weapon.reserve + amount) })),
  })),
  selectWeapon: (index) => set((state) => (index >= 0 && index < state.weapons.length ? { weaponIndex: index } : {})),
  addResource: (name, amount = 1) => set((state) => ({ resources: { ...state.resources, [name]: (state.resources[name] ?? 0) + amount } })),
  addUpgrade: (name, cost = 0) => {
    const state = get();
    if (state.upgrades.includes(name)) return false;
    if (cost > 0 && state.coins < cost) return false;
    set({ upgrades: [...state.upgrades, name], coins: Math.max(0, state.coins - cost) });
    return true;
  },
  addTask: () => set((state) => ({ tasksDone: state.tasksDone + 1 })),
  addBuild: () => set((state) => ({ buildProgress: state.buildProgress + 1 })),
  addInventory: (item) => set((state) => ({ inventory: state.inventory.includes(item) ? state.inventory : [...state.inventory, item] })),
  resetRound: () => set((state) => ({
    status: 'playing',
    health: state.maxHealth,
    elapsed: 0,
    progress: 0,
    kills: 0,
    deaths: 0,
    timeLeft: state.timeLimit,
    lap: 1,
    speed: 0,
    notice: null,
    score: 0,
    resources: {},
    upgrades: [],
    inventory: [],
    tasksDone: 0,
    buildProgress: 0,
    weapons: state.weapons.map((weapon) => ({ ...weapon, ammo: weapon.magSize, reserve: Math.max(weapon.reserve, weapon.magSize * 3) })),
  })),
  win: () => set((state) => (state.status === 'won' ? {} : { status: 'won', score: state.score + 500 })),
  lose: (reason) => set((state) => (state.status === 'lost' ? {} : { status: 'lost', notice: reason ? { text: reason, tone: 'danger', at: Date.now() } : state.notice })),
}));

export function currentWeaponLabel(state: RuntimeState) {
  return state.weapons[state.weaponIndex]?.name ?? 'Unarmed';
}
