import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_GAME_SETTINGS, INITIAL_SCENE } from '@bloxer/shared';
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
    await expect(generateBloxerGame({ prompt: 'Make any game please.' })).rejects.toThrow(/does not match the Bloxer engine format/);
  });

  it('does not retry a provider rate limit indefinitely', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: { message: 'quota' } }), { status: 429 }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(generateBloxerGame({ prompt: 'Make any game please.' })).rejects.toThrow(/too many requests/);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
