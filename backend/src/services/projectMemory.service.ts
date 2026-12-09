import { createHash } from 'node:crypto';
import { KENNEY_ASSETS } from '@bloxer/shared';
import type { GameSettingsData, ProjectAIMemory, SceneData, SceneObject } from '@bloxer/shared';

const EDIT_CONTEXT_CHAR_LIMIT = 48_000;
const DETAIL_OBJECT_LIMIT = 96;
const CATALOG_OBJECT_LIMIT = 128;
const RULE_CONTEXT_LIMIT = 48;

function requestTerms(prompt: string): string[] {
  return [...new Set(prompt.toLowerCase().split(/[^a-z0-9_]+/).filter((term) => term.length > 2))];
}

function objectRelevance(object: SceneObject, terms: string[]): number {
  const text = `${object.name} ${object.kind} ${object.tag ?? ''} ${object.assetId ?? ''}`.toLowerCase();
  const matches = terms.reduce((count, term) => count + (text.includes(term) ? 2 : 0), 0);
  const gameplayPriority = ['spawn', 'checkpoint', 'finish', 'hazard', 'door', 'collectible'].includes(object.tag ?? object.kind) ? 1 : 0;
  return matches + gameplayPriority;
}

/** Bounded, edit-oriented context. Full original data stays server-side for preservation/validation. */
export function buildProjectAIEditContext(input: {
  title: string;
  description: string;
  scene: SceneData;
  settings: GameSettingsData;
  prompt: string;
}): { context: Record<string, unknown>; serialized: string } {
  const terms = requestTerms(input.prompt);
  const rankedObjects = input.scene.objects
    .map((object, index) => ({ object, index, score: objectRelevance(object, terms) }))
    .sort((a, b) => b.score - a.score || a.index - b.index);
  const detailObjects = rankedObjects.slice(0, DETAIL_OBJECT_LIMIT).map(({ object }) => object);
  const objectCatalog = rankedObjects.slice(DETAIL_OBJECT_LIMIT, DETAIL_OBJECT_LIMIT + CATALOG_OBJECT_LIMIT).map(({ object }) => ({
    id: object.id, name: object.name, kind: object.kind,
    ...(object.tag ? { tag: object.tag } : {}),
    ...(object.assetId ? { assetId: object.assetId } : {}),
  }));
  const rankedRules = input.scene.rules
    .map((rule, index) => {
      const linkedIds = [rule.trigger.objectId, ...rule.actions.map((action) => action.objectId)].filter(Boolean);
      const linkedObjects = input.scene.objects.filter((object) => linkedIds.includes(object.id));
      const text = `${rule.name} ${rule.trigger.type} ${rule.actions.map((action) => action.type).join(' ')} ${linkedObjects.map((object) => `${object.name} ${object.tag ?? ''}`).join(' ')}`.toLowerCase();
      return { rule, index, score: terms.reduce((score, term) => score + (text.includes(term) ? 2 : 0), 0) + (rule.enabled ? 1 : 0) };
    })
    .sort((a, b) => b.score - a.score || a.index - b.index);
  const scripts = input.scene.scripts.map((script) => ({
    id: script.id,
    name: script.name,
    enabled: script.enabled,
    codeLength: script.code.length,
    sha256: createHash('sha256').update(script.code).digest('hex'),
  }));
  const assetCatalog = [...new Set(input.scene.objects.flatMap((object) => object.assetId ? [object.assetId] : []))].slice(0, 60).map((id) => {
    const kenney = KENNEY_ASSETS.find((asset) => asset.id === id);
    return kenney ? { id, name: kenney.name, type: kenney.type, category: kenney.category, pack: kenney.pack, description: kenney.description.slice(0, 160) } : { id, type: 'existing-project-asset' };
  });
  const context: Record<string, unknown> = {
    project: { title: input.title, description: input.description.slice(0, 1000), settings: input.settings },
    scene: {
      version: input.scene.version,
      spawn: input.scene.spawn,
      world: input.scene.world,
      objectCount: input.scene.objects.length,
      objects: detailObjects,
      objectCatalog,
      omittedObjectCount: Math.max(0, input.scene.objects.length - detailObjects.length - objectCatalog.length),
      ruleCount: input.scene.rules.length,
      rules: rankedRules.slice(0, RULE_CONTEXT_LIMIT).map(({ rule }) => rule),
      omittedRuleCount: Math.max(0, input.scene.rules.length - RULE_CONTEXT_LIMIT),
      scripts,
      assets: assetCatalog,
    },
    contextPolicy: 'This is a bounded view of the existing project. Objects omitted from the view, all scripts, and unmentioned rules are preserved by the server unless the user explicitly requests deletion. Script source code is protected and is not included in AI context.',
  };

  let serialized = JSON.stringify(context);
  while (serialized.length > EDIT_CONTEXT_CHAR_LIMIT) {
    const scene = context.scene as { objects: SceneObject[]; objectCatalog: Array<unknown>; rules: Array<unknown>; assets: Array<unknown>; omittedObjectCount: number; omittedRuleCount: number };
    if (scene.objects.length > 24) {
      const removed = scene.objects.pop();
      scene.omittedObjectCount += removed ? 1 : 0;
    } else if (scene.rules.length > 8) {
      scene.rules.pop();
      scene.omittedRuleCount += 1;
    } else if (scene.objectCatalog.length > 16) {
      scene.objectCatalog.pop();
      scene.omittedObjectCount += 1;
    } else if (scene.assets.length > 12) {
      scene.assets.pop();
    } else {
      break;
    }
    serialized = JSON.stringify(context);
  }
  return { context, serialized };
}

export function buildProjectAIMemory(input: {
  scene: SceneData;
  prompt: string;
  assistantMessage: string;
  plan: string[];
  previous?: ProjectAIMemory;
}): ProjectAIMemory {
  const objectKinds = [...new Set(input.scene.objects.map((object) => object.kind))].sort();
  const ruleTriggers = [...new Set(input.scene.rules.filter((rule) => rule.enabled).map((rule) => rule.trigger.type))].sort();
  const ruleActions = [...new Set(input.scene.rules.filter((rule) => rule.enabled).flatMap((rule) => rule.actions.map((action) => action.type)))].sort();
  const assetIds = [...new Set(input.scene.objects.flatMap((object) => object.assetId ? [object.assetId] : []))].sort();
  const implementedFeatures = [
    `${input.scene.objects.length} scene objects across ${objectKinds.length ? objectKinds.join(', ') : 'no object types'}`,
    `${input.scene.rules.filter((rule) => rule.enabled).length} active server-side game rules`,
    ...(ruleTriggers.length ? [`Rule triggers: ${ruleTriggers.join(', ')}`] : []),
    ...(ruleActions.length ? [`Rule actions: ${ruleActions.join(', ')}`] : []),
    ...(input.scene.scripts.length ? [`${input.scene.scripts.length} existing script modules`] : []),
    ...(assetIds.length ? [`Stock assets in use: ${assetIds.join(', ')}`] : []),
  ].slice(0, 20);
  const summary = [
    `Bloxer SceneData v${input.scene.version}; ${input.scene.objects.length} objects; ${input.scene.rules.length} rules; ${input.scene.scripts.length} script modules.`,
    `Multiplayer capacity ${input.scene.world.maxPlayers}; movement speed ${input.scene.world.walkSpeed}; mobile controls ${input.scene.world.mobileControls ? 'enabled' : 'disabled'}.`,
    `Game mode: ${input.scene.world.gameMode ?? '3d'}.`,
    `Object kinds present: ${objectKinds.join(', ') || 'none'}.`,
  ].join(' ');
  const assistantText = input.assistantMessage.trim().slice(0, 1200);
  const previousChanges = [...(input.previous?.previousChanges ?? []), assistantText].filter(Boolean).slice(-5);
  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    architectureSummary: summary.slice(0, 800),
    implementedFeatures,
    assetIds,
    previousChanges,
    lastPrompt: input.prompt.slice(0, 3000),
    currentPlan: input.plan.slice(0, 8).map((step) => step.slice(0, 180)),
  };
}
