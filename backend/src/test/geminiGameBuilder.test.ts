import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_GAME_SETTINGS, INITIAL_SCENE, KENNEY_ASSETS } from '@bloxer/shared';
import { generateBloxerGame } from '../services/geminiGameBuilder.js';

const definition = {
  title: 'Forest Obby',
  description: 'A compact obstacle course.',
  assistantMessage: 'I built the course with checkpoints and a finish goal.',
  settings: DEFAULT_GAME_SETTINGS,
  sceneData: INITIAL_SCENE,
};

afterEach(() => vi.unstubAllGlobals());

describe('Gemini Bloxer definition service', () => {
  it('uses the Gemini structured JSON response and validates it as an engine scene', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: JSON.stringify(definition) }] } }],
      usageMetadata: { promptTokenCount: 20, candidatesTokenCount: 100, totalTokenCount: 120 },
    }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const result = await generateBloxerGame({ prompt: 'Make a forest obby with checkpoints.' });
    expect(result.title).toBe('Forest Obby');
    expect(result.sceneData.objects).toHaveLength(INITIAL_SCENE.objects.length);
    expect(result.usage.totalTokens).toBe(120);
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain('gemini-test-model:generateContent');
    expect(String(fetchMock.mock.calls[0]?.[0])).not.toContain('key=');
    expect((fetchMock.mock.calls[0]?.[1] as RequestInit).headers).toMatchObject({ 'x-goog-api-key': 'test-gemini-key' });
  });

  it('offers actual indexed Kenney models to Gemini and accepts their IDs in a new 3D scene', async () => {
    const tree = KENNEY_ASSETS.find((asset) => asset.category === 'Nature')!;
    const sceneData = structuredClone(INITIAL_SCENE);
    sceneData.world.gameMode = '3d';
    sceneData.objects.push({
      id: 'kenney-tree', name: tree.name, kind: 'model', assetId: tree.id,
      position: { x: 3, y: 0, z: -4 }, rotation: { x: 0, y: 0, z: 0 }, scale: { x: 1, y: 1, z: 1 },
      color: '#ffffff', material: 'plastic', transparency: 0, visible: true, physics: 'static', collidable: true,
    });
    const fetchMock = vi.fn().mockImplementation(async (_url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body));
      const prompt = body.contents.at(-1).parts[0].text as string;
      expect(prompt).toContain(tree.id);
      expect(prompt).toContain(tree.name);
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ ...definition, sceneData }) }] } }] }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);
    const result = await generateBloxerGame({ prompt: 'Create a forest adventure with trees.' });
    expect(result.sceneData.world.gameMode).toBe('3d');
    expect(result.sceneData.objects.find((object) => object.id === 'kenney-tree')?.assetId).toBe(tree.id);
  });

  it('preserves existing project scripts during AI edits and includes project memory as context', async () => {
    const sceneData = structuredClone(INITIAL_SCENE);
    sceneData.scripts = [{ id: 'legacy-script', name: 'Legacy', code: 'ctx.addScore(1);', enabled: true }];
    const current = { title: 'Existing project', description: 'A saved project.', sceneData, settings: DEFAULT_GAME_SETTINGS };
    const fetchMock = vi.fn().mockImplementation(async (_url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body));
      const prompt = body.contents.at(-1).parts[0].text as string;
      expect(prompt).toContain('Persistent project development memory');
      expect(prompt).toContain('Bounded current project context');
      expect(prompt).not.toContain('ctx.addScore(1)');
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ ...definition, sceneData }) }] } }] }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);
    const result = await generateBloxerGame({
      prompt: 'Make the forest brighter.',
      current,
      memory: {
        version: 1,
        updatedAt: new Date().toISOString(),
        architectureSummary: 'Existing Bloxer project with a saved script.',
        implementedFeatures: ['A saved project script'],
        assetIds: [],
        previousChanges: [],
        lastPrompt: 'Create the project',
        currentPlan: [],
      },
    });
    expect(result.sceneData.scripts).toEqual(sceneData.scripts);
  });

  it('preserves existing project scripts even if the model attempts to change them', async () => {
    const originalScene = structuredClone(INITIAL_SCENE);
    originalScene.scripts = [{ id: 'legacy-script', name: 'Legacy', code: 'ctx.addScore(1);', enabled: true }];
    const changedScene = structuredClone(originalScene);
    changedScene.scripts[0]!.code = 'ctx.addScore(1000000);';
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: JSON.stringify({ ...definition, sceneData: changedScene }) }] } }],
    }), { status: 200 })));
    const result = await generateBloxerGame({
      prompt: 'Change the script.',
      current: { title: 'Existing project', description: '', sceneData: originalScene, settings: DEFAULT_GAME_SETTINGS },
    });
    expect(result.sceneData.scripts).toEqual(originalScene.scripts);
    expect(result.sceneData.scripts[0]?.code).toBe('ctx.addScore(1);');
  });

  it('keeps omitted existing objects and rules in edits unless the user asks to remove them', async () => {
    const originalScene = structuredClone(INITIAL_SCENE);
    originalScene.rules = [{
      id: 'finish-rule', name: 'Finish rule', enabled: true,
      trigger: { type: 'touch', objectId: originalScene.objects.at(-1)!.id },
      actions: [{ type: 'end_round' }],
    }];
    const partialScene = { ...structuredClone(originalScene), objects: [originalScene.objects[0]!], rules: [], scripts: [] };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: JSON.stringify({ ...definition, sceneData: partialScene }) }] } }],
    }), { status: 200 })));
    const result = await generateBloxerGame({
      prompt: 'Change the starting platform color.',
      current: { title: 'Existing project', description: '', sceneData: originalScene, settings: DEFAULT_GAME_SETTINGS },
    });
    expect(result.sceneData.objects.map((object) => object.id)).toEqual(originalScene.objects.map((object) => object.id));
    expect(result.sceneData.rules).toEqual(originalScene.rules);
  });

  it('explains a model not found response without retrying', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: { status: 'NOT_FOUND', message: 'model is not available' } }), { status: 404 }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(generateBloxerGame({ prompt: 'Make a small game.' })).rejects.toThrow(/could not find or access model/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('rejects a malformed game definition instead of passing it to the runtime', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: JSON.stringify({ ...definition, sceneData: { objects: [{ code: 'alert(1)' }] } }) }] } }],
    }), { status: 200 })));
    await expect(generateBloxerGame({ prompt: 'Make any game please.' })).rejects.toThrow(/invalid game definition|does not match the Bloxer engine format/);
  });

  it('does not retry a provider rate limit indefinitely', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: { message: 'quota' } }), { status: 429 }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(generateBloxerGame({ prompt: 'Make any game please.' })).rejects.toThrow(/too many requests/);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
