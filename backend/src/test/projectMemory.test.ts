import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_SETTINGS, INITIAL_SCENE } from '@bloxer/shared';
import { buildProjectAIEditContext, buildProjectAIMemory } from '../services/projectMemory.service.js';
import { sceneSchema } from '../validators/schemas.js';

describe('project AI memory', () => {
  it('applies backward-compatible environment defaults to older saved scenes', () => {
    const oldScene = structuredClone(INITIAL_SCENE);
    delete oldScene.world.weather;
    delete oldScene.world.timeOfDay;
    delete oldScene.world.dayNightCycle;
    delete oldScene.world.gameMode;
    const parsed = sceneSchema.safeParse(oldScene);
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.world).toMatchObject({ weather: 'clear', timeOfDay: 12, dayNightCycle: false, gameMode: '3d' });
  });

  it('derives context from the actual scene and carries the bounded AI change history', () => {
    const scene = structuredClone(INITIAL_SCENE);
    scene.rules[0] = {
      id: 'collect-rule',
      name: 'Collect coin',
      enabled: true,
      trigger: { type: 'collect', objectId: scene.objects[1]!.id },
      actions: [{ type: 'add_score', value: 10 }],
    };
    const prior = {
      version: 1 as const,
      updatedAt: new Date(0).toISOString(),
      architectureSummary: '',
      implementedFeatures: [],
      assetIds: [],
      previousChanges: ['Change 1', 'Change 2', 'Change 3', 'Change 4', 'Change 5'],
      lastPrompt: '',
      currentPlan: [],
    };
    const memory = buildProjectAIMemory({
      scene,
      prompt: 'Add a coin path',
      assistantMessage: 'Added a coin path and score rule.',
      plan: ['Place coins', 'Connect collection to score'],
      previous: prior,
    });

    expect(memory.architectureSummary).toContain(`${scene.objects.length} objects`);
    expect(memory.implementedFeatures).toContain('1 active server-side game rules');
    expect(memory.implementedFeatures).toContain('Rule triggers: collect');
    expect(memory.implementedFeatures).toContain('Rule actions: add_score');
    expect(memory.previousChanges).toHaveLength(5);
    expect(memory.previousChanges.at(-1)).toBe('Added a coin path and score rule.');
    expect(memory.currentPlan).toEqual(['Place coins', 'Connect collection to score']);
    expect(memory.lastPrompt).toBe('Add a coin path');
  });

  it('builds a bounded edit context with relevant objects and protected script metadata only', () => {
    const scene = structuredClone(INITIAL_SCENE);
    const template = scene.objects[0]!;
    scene.objects = Array.from({ length: 400 }, (_, index) => ({
      ...structuredClone(template),
      id: `object_${index}`,
      name: index === 399 ? 'Blue Key' : `Decoration ${index}`,
    }));
    scene.scripts = [{ id: 'quest-script', name: 'Quest Manager', code: 'SECRET_SCRIPT_SOURCE', enabled: true }];

    const result = buildProjectAIEditContext({
      title: 'Key Quest', description: 'A large test scene', scene,
      settings: DEFAULT_GAME_SETTINGS,
      prompt: 'Move the blue key near the start.',
    });
    const context = result.context as { scene: { objectCount: number; objects: Array<{ name: string }>; omittedObjectCount: number; scripts: Array<{ name: string; codeLength: number; sha256: string }> } };
    expect(result.serialized.length).toBeLessThanOrEqual(48_000);
    expect(context.scene.objectCount).toBe(400);
    expect(context.scene.objects.some((object) => object.name === 'Blue Key')).toBe(true);
    expect(context.scene.omittedObjectCount).toBeGreaterThan(0);
    expect(context.scene.scripts[0]).toMatchObject({ name: 'Quest Manager', codeLength: 'SECRET_SCRIPT_SOURCE'.length });
    expect(context.scene.scripts[0]?.sha256).toHaveLength(64);
    expect(result.serialized).not.toContain('SECRET_SCRIPT_SOURCE');
  });
});
