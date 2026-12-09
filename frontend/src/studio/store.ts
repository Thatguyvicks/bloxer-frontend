import { create } from 'zustand';
import type { GameSettingsData, SceneData, SceneObject } from '@bloxer/shared';
import { INITIAL_SCENE, DEFAULT_GAME_SETTINGS, KENNEY_ASSETS, normalizeKenneyScene } from '@bloxer/shared';

export type EditorTool = 'select' | 'translate' | 'rotate' | 'scale';
export type EditorTab = 'hierarchy' | 'assets' | 'characters' | 'tilemaps' | 'animations' | 'logic' | 'scripts';

interface EditorSnapshot {
  scene: SceneData;
  settings: GameSettingsData;
  title: string;
  description: string;
  thumbnail?: string;
}

interface EditorState {
  scene: SceneData;
  settings: GameSettingsData;
  title: string;
  description: string;
  thumbnail?: string;
  selectedId: string | null;
  tool: EditorTool;
  tab: EditorTab;
  snap: boolean;
  grid: boolean;
  dirty: boolean;
  saving: boolean;
  lastSavedAt: string | null;
  history: EditorSnapshot[];
  future: EditorSnapshot[];
  load: (input: { scene: SceneData; settings: GameSettingsData; title: string; description: string; thumbnail?: string }) => void;
  recoverDraft: (input: EditorSnapshot) => void;
  setTool: (tool: EditorTool) => void;
  setTab: (tab: EditorTab) => void;
  setSnap: (snap: boolean) => void;
  setGrid: (grid: boolean) => void;
  select: (id: string | null) => void;
  addObject: (partial: Partial<SceneObject> & { name?: string; kind: SceneObject['kind'] }) => string;
  addStockAsset: (assetId: string, position?: { x: number; y: number; z: number }) => string | null;
  updateObject: (id: string, patch: Partial<SceneObject>, record?: boolean) => void;
  updateSelected: (patch: Partial<SceneObject>, record?: boolean) => void;
  removeObject: (id: string) => void;
  duplicateObject: (id: string) => void;
  setWorld: (patch: Partial<SceneData['world']>) => void;
  setSpawn: (position: { x: number; y: number; z: number }, rotationY?: number) => void;
  setScene: (scene: SceneData, record?: boolean) => void;
  setSettings: (patch: Partial<GameSettingsData>) => void;
  setMeta: (patch: { title?: string; description?: string; thumbnail?: string }) => void;
  setSaving: (saving: boolean, savedAt?: string) => void;
  markSaved: (savedAt?: string) => void;
  undo: () => void;
  redo: () => void;
  reset: () => void;
}

const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const snapshot = (state: EditorSnapshot): EditorSnapshot => clone({
  scene: state.scene,
  settings: state.settings,
  title: state.title,
  description: state.description,
  thumbnail: state.thumbnail,
});
const recordHistory = (history: EditorSnapshot[], current: EditorSnapshot) => [...history.slice(-39), snapshot(current)];

const uniqueId = (prefix = 'obj') =>
  `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

function baseObject(partial: Partial<SceneObject> & { kind: SceneObject['kind'] }): SceneObject {
  return {
    id: partial.id ?? uniqueId(),
    name: partial.name ?? partial.kind,
    kind: partial.kind,
    assetId: partial.assetId,
    position: partial.position ?? { x: 0, y: 1, z: 0 },
    rotation: partial.rotation ?? { x: 0, y: 0, z: 0 },
    scale: partial.scale ?? { x: 1, y: 1, z: 1 },
    color: partial.color ?? '#7c5cff',
    material: partial.material ?? 'plastic',
    transparency: partial.transparency ?? 0,
    metalness: partial.metalness,
    roughness: partial.roughness,
    visible: partial.visible ?? true,
    locked: partial.locked ?? false,
    parentId: partial.parentId ?? null,
    physics: partial.physics ?? 'static',
    collidable: partial.collidable ?? partial.kind !== 'light',
    tag: partial.tag,
    points: partial.points,
    intensity: partial.intensity,
  };
}

export const useEditorStore = create<EditorState>((set, get) => ({
  scene: normalizeKenneyScene(clone(INITIAL_SCENE)),
  settings: { ...DEFAULT_GAME_SETTINGS },
  title: 'Untitled world',
  description: '',
  thumbnail: undefined,
  selectedId: null,
  tool: 'translate',
  tab: 'hierarchy',
  snap: true,
  grid: true,
  dirty: false,
  saving: false,
  lastSavedAt: null,
  history: [],
  future: [],

  load: ({ scene, settings, title, description, thumbnail }) => {
    const normalizedScene = normalizeKenneyScene(scene);
    set({
      scene: clone(normalizedScene),
      settings: { ...DEFAULT_GAME_SETTINGS, ...settings },
      title,
      description,
      thumbnail,
      selectedId: null,
      dirty: JSON.stringify(normalizedScene) !== JSON.stringify(scene),
      history: [],
      future: [],
      lastSavedAt: null,
    });
  },

  recoverDraft: ({ scene, settings, title, description, thumbnail }) => {
    const normalizedScene = normalizeKenneyScene(scene);
    set({
      scene: clone(normalizedScene),
      settings: { ...DEFAULT_GAME_SETTINGS, ...settings },
      title,
      description,
      thumbnail,
      selectedId: null,
      dirty: true,
      history: [],
      future: [],
    });
  },

  setTool: (tool) => set({ tool }),
  setTab: (tab) => set({ tab }),
  setSnap: (snap) => set({ snap }),
  setGrid: (grid) => set({ grid }),
  select: (selectedId) => set({ selectedId }),

  addObject: (partial) => {
    const candidate = baseObject(partial);
    const object = normalizeKenneyScene({ ...get().scene, objects: [candidate] }).objects[0]!;
    set((state) => ({
      scene: { ...state.scene, objects: [...state.scene.objects, object] },
      selectedId: object.id,
      dirty: true,
      history: recordHistory(state.history, state),
      future: [],
    }));
    return object.id;
  },

  addStockAsset: (assetId, position) => {
    const kenney = KENNEY_ASSETS.find((item) => item.id === assetId);
    if (kenney) {
      const maxDimension = kenney.dimensions ? Math.max(kenney.dimensions.x, kenney.dimensions.y, kenney.dimensions.z) : 0;
      const fit = maxDimension > 0 ? (kenney.type === 'character' ? 1.7 : 2.5) / maxDimension : 1;
      const scale = { x: fit, y: fit, z: fit };
      const collectible = /coin|gem|crystal|heart|star|key|chest/i.test(`${kenney.name} ${kenney.tags.join(' ')}`);
      const kind: SceneObject['kind'] = kenney.type === 'character' ? 'npc' : collectible ? 'collectible' : 'model';
      return get().addObject({
        name: kenney.name, kind, assetId: kenney.id, position: position ?? { x: 0, y: kind === 'model' ? 0 : 0.8, z: 0 },
        rotation: kenney.defaultRotation, scale, color: '#ffffff', material: 'plastic',
        collidable: kind === 'model', physics: kind === 'model' ? 'static' : 'none',
        tag: kenney.type === 'character' ? 'npc' : collectible ? 'coin' : undefined, points: collectible ? 10 : undefined,
      });
    }
    return null;
  },

  updateObject: (id, patch, record = true) => {
    set((state) => ({
      scene: {
        ...state.scene,
        objects: state.scene.objects.map((object) => (object.id === id ? { ...object, ...patch } : object)),
      },
      dirty: true,
      history: record ? recordHistory(state.history, state) : state.history,
      future: record ? [] : state.future,
    }));
  },

  updateSelected: (patch, record = true) => {
    const id = get().selectedId;
    if (!id) return;
    get().updateObject(id, patch, record);
  },

  removeObject: (id) => {
    set((state) => ({
      scene: { ...state.scene, objects: state.scene.objects.filter((object) => object.id !== id) },
      selectedId: state.selectedId === id ? null : state.selectedId,
      dirty: true,
      history: recordHistory(state.history, state),
      future: [],
    }));
  },

  duplicateObject: (id) => {
    const source = get().scene.objects.find((object) => object.id === id);
    if (!source) return;
    const copy: SceneObject = {
      ...clone(source),
      id: uniqueId(),
      name: `${source.name} copy`,
      position: { x: source.position.x + 2, y: source.position.y, z: source.position.z },
    };
    set((state) => ({
      scene: { ...state.scene, objects: [...state.scene.objects, copy] },
      selectedId: copy.id,
      dirty: true,
      history: recordHistory(state.history, state),
      future: [],
    }));
  },

  setWorld: (patch) =>
    set((state) => ({
      scene: { ...state.scene, world: { ...state.scene.world, ...patch } },
      dirty: true,
      history: recordHistory(state.history, state),
      future: [],
    })),

  setSpawn: (position, rotationY = get().scene.spawn.rotationY) =>
    set((state) => ({
      scene: { ...state.scene, spawn: { position, rotationY } },
      dirty: true,
      history: recordHistory(state.history, state),
      future: [],
    })),

  setScene: (input, record = true) =>
    {
    const scene = normalizeKenneyScene(input);
    return set((state) => ({
      scene: clone(scene),
      selectedId: scene.objects.some((object) => object.id === state.selectedId) ? state.selectedId : null,
      dirty: true,
      history: record ? recordHistory(state.history, state) : state.history,
      future: record ? [] : state.future,
    }));
    },

  setSettings: (patch) => set((state) => ({
    settings: { ...state.settings, ...patch },
    dirty: true,
    history: recordHistory(state.history, state),
    future: [],
  })),

  setMeta: (patch) => set((state) => ({
    ...patch,
    dirty: true,
    history: recordHistory(state.history, state),
    future: [],
  })),

  setSaving: (saving, savedAt) => set({ saving, ...(savedAt ? { lastSavedAt: savedAt } : {}) }),

  markSaved: (savedAt) => set({ dirty: false, saving: false, lastSavedAt: savedAt ?? new Date().toISOString() }),

  undo: () => {
    const { history } = get();
    const previous = history[history.length - 1];
    if (!previous) return;
    set((state) => ({
      ...previous,
      history: state.history.slice(0, -1),
      future: [snapshot(state), ...state.future].slice(0, 40),
      dirty: true,
      selectedId: previous.scene.objects.some((object) => object.id === state.selectedId) ? state.selectedId : null,
    }));
  },

  redo: () => {
    const { future } = get();
    const next = future[0];
    if (!next) return;
    set((state) => ({
      ...next,
      future: state.future.slice(1),
      history: recordHistory(state.history, state),
      dirty: true,
      selectedId: next.scene.objects.some((object) => object.id === state.selectedId) ? state.selectedId : null,
    }));
  },

  reset: () =>
    set({
      scene: normalizeKenneyScene(clone(INITIAL_SCENE)),
      settings: { ...DEFAULT_GAME_SETTINGS },
      title: 'Untitled world',
      description: '',
      thumbnail: undefined,
      selectedId: null,
      dirty: false,
      history: [],
      future: [],
      saving: false,
      lastSavedAt: null,
    }),
}));

export const selectedObject = (state: EditorState): SceneObject | null =>
  state.selectedId ? state.scene.objects.find((object) => object.id === state.selectedId) ?? null : null;

export function objectIcon(kind: string): string {
  switch (kind) {
    case 'spawn':
      return '◉';
    case 'collectible':
      return '◈';
    case 'checkpoint':
      return '⚑';
    case 'door':
      return '▯';
    case 'light':
      return '☀';
    case 'water':
      return '≋';
    case 'terrain':
      return '▦';
    case 'npc':
      return '☺';
    case 'model':
      return '◆';
    case 'sphere':
      return '●';
    case 'cylinder':
      return '⬢';
    case 'cone':
      return '▲';
    case 'torus':
      return '◎';
    case 'plane':
      return '▭';
    default:
      return '■';
  }
}
