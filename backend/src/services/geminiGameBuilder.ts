import { INITIAL_SCENE, KENNEY_ASSETS, normalizeKenneyScene } from '@bloxer/shared';
import type { GameSettingsData, ProjectAIMemory, SceneData, SceneObject, LogicRule } from '@bloxer/shared';
import { sceneSchema, settingsSchema } from '../validators/schemas.js';
import { getEnv } from '../config/env.js';
import { ApiError } from '../utils/http.js';
import { buildProjectAIEditContext } from './projectMemory.service.js';

export interface GeneratedBloxerGame {
  title: string;
  description: string;
  sceneData: SceneData;
  settings: GameSettingsData;
  assistantMessage: string;
  developmentPlan: string[];
  usage: { promptTokens?: number; outputTokens?: number; totalTokens?: number };
}

const ENGINE_CAPABILITIES = `Bloxer is a Kenney-only 3D game platform. Every visible scene object must reference an exact assetId from the supplied Kenney GLB catalog. Do not create or reference sprites, 2D scenes, stock primitive assets, uploaded images, cubes, spheres, or cylinders as visible objects. Use an actual Kenney model for terrain, floors, platforms, characters, props, buildings, vehicles and pickups; choose varied matching models and set transforms/scale for a playable level. Invisible collision helpers may use geometry, but visible meshes must be Kenney models. Use kind 'npc' for characters, 'collectible' with tag 'coin' and points for collectible Kenney models, kind 'spawn' and 'checkpoint' for functional markers, and 'model' for other Kenney assets. Every object, including spawn/checkpoint/floor, still needs a valid catalog assetId. Embedded model materials and available animations are retained. New worlds use 3D perspective and x/y/z coordinates. New projects have no arbitrary custom scripts. Supported rules: triggers touch,enter_area,collect,checkpoint,timer,player_join,round_start; actions add_score,give_coins,open_door,teleport,play_sound,show_message,set_visible,end_round. Multiplayer is server hosted up to world.maxPlayers.`;

function relevantKenneyAssets(prompt: string) {
  const terms = new Set(prompt.toLowerCase().split(/[^a-z0-9]+/).filter((term) => term.length > 2));
  const genreRules: Array<[RegExp, string[]]> = [
    [/obby|obstacle|platform|parkour/, ['Buildings', 'Architecture', 'Nature', 'Props']],
    [/forest|survival|adventure|rpg|horror|zombie|explor/, ['Nature', 'Buildings', 'Architecture', 'Characters', 'Furniture', 'Props', 'Weapons']],
    [/\brac(?:e|ing)?\b|\bcars?\b|\bdriv(?:e|ing)\b|\bvehicles?\b/, ['Vehicles', 'Buildings', 'Nature', 'Props']],
    [/shooter|fps|weapon|battle/, ['Characters', 'Buildings', 'Architecture', 'Weapons', 'Props']],
    [/simulat|sandbox|tycoon|city/, ['Buildings', 'Furniture', 'Vehicles', 'Props']],
    [/space|sci.fi|alien/, ['Environments', 'Characters', 'Props']],
  ];
  const desired = new Set(genreRules.filter(([pattern]) => pattern.test(prompt)).flatMap(([, categories]) => categories));
  const ranked = KENNEY_ASSETS.map((asset) => {
    let score = desired.has(asset.category) ? 2 : 0;
    for (const term of terms) if (`${asset.name} ${asset.category} ${asset.pack} ${asset.tags.join(' ')}`.toLowerCase().includes(term)) score += 4;
    if (asset.type === 'character' && /player|character|npc|zombie|enemy|survival|rpg|adventure|horror/i.test(prompt)) score += 3;
    if (asset.animations.length) score += 1;
    return { asset, score };
  }).sort((a, b) => b.score - a.score || a.asset.id.localeCompare(b.asset.id));
  const result: typeof KENNEY_ASSETS = [];
  const perModelName = new Map<string, number>();
  for (const { asset, score } of ranked) {
    const stem = asset.name.replace(/\s+\d+$/, '').toLowerCase();
    const count = perModelName.get(stem) ?? 0;
    if (count >= 2) continue;
    if (result.length < 120 && (score > 0 || result.length < 40)) { result.push(asset); perModelName.set(stem, count + 1); }
  }
  return result.map((asset) => ({ id: asset.id, name: asset.name, category: asset.category, kind: asset.kind, tags: asset.tags, scale: asset.scale, dimensions: asset.dimensions, animations: asset.animations }));
}

function extractJson(text: string): unknown {
  const trimmed = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  try {
    return JSON.parse(trimmed);
  } catch {
    throw ApiError.unavailable('Gemini returned an invalid game definition. Please try a more specific prompt.');
  }
}

function mergePreservingOmitted<T extends { id: string }>(generated: T[], existing: T[], allowDeletion: boolean): T[] {
  if (allowDeletion) return generated;
  const replacements = new Map(generated.map((item) => [item.id, item]));
  const existingIds = new Set(existing.map((item) => item.id));
  return [
    ...existing.map((item) => replacements.get(item.id) ?? item),
    ...generated.filter((item) => !existingIds.has(item.id)),
  ];
}

function validateDefinition(input: unknown, current?: { sceneData: SceneData }, prompt = ''): GeneratedBloxerGame {
  const parsed = input as Record<string, unknown> | null;
  if (!parsed || typeof parsed !== 'object') throw ApiError.unavailable('Gemini returned an invalid game definition.');
  const generatedScene = parsed.sceneData as (Partial<SceneData> & { objects?: SceneObject[]; rules?: LogicRule[] }) | undefined;
  if (!generatedScene || !Array.isArray(generatedScene.objects) || !Array.isArray(generatedScene.rules)) {
    throw ApiError.unavailable('Gemini returned an invalid game definition.');
  }
  if (generatedScene.objects.length > 500) throw ApiError.unavailable('Generated edit exceeds the 500-object AI change limit. Please narrow the requested change.');
  const kenneyIds = new Set(KENNEY_ASSETS.map((asset) => asset.id));
  if (!current && generatedScene.objects.some((object) => object.assetId && !kenneyIds.has(object.assetId))) {
    throw ApiError.unavailable('Generated scene references a non-Kenney asset. Please retry.');
  }
  const asksToDelete = /\b(delete|remove|erase|clear)\b/i.test(prompt);
  const allowObjectDeletion = Boolean(current && asksToDelete && (
    /\b(all|everything|objects?|platforms?|obstacles?|assets?)\b/i.test(prompt)
    || current.sceneData.objects.some((object) => [object.name, object.id, object.kind, object.tag].filter(Boolean).some((label) => prompt.toLowerCase().includes(String(label).toLowerCase())))
  ));
  const allowRuleDeletion = Boolean(current && asksToDelete && (
    /\b(all|everything|rules?|logic|triggers?)\b/i.test(prompt)
    || current.sceneData.rules.some((rule) => prompt.toLowerCase().includes(rule.name.toLowerCase()))
  ));
  const requestsCharacterDesign = /\b(character|avatar|npc|animation|upgrade|progression|ability|abilities|outfit)\b/i.test(prompt);
  const sceneCandidate = {
    ...generatedScene,
    spawn: generatedScene.spawn ?? current?.sceneData.spawn ?? INITIAL_SCENE.spawn,
    world: {
      ...INITIAL_SCENE.world,
      ...current?.sceneData.world,
      ...generatedScene.world,
      gameMode: '3d' as const,
    },
    objects: current ? mergePreservingOmitted(generatedScene.objects, current.sceneData.objects, allowObjectDeletion) : generatedScene.objects,
    rules: current ? mergePreservingOmitted(generatedScene.rules, current.sceneData.rules, allowRuleDeletion) : generatedScene.rules,
    // Script source remains authoritative in the saved project and never comes from model output.
    scripts: current ? current.sceneData.scripts : generatedScene.scripts,
    // The AI may focus on engine scene objects; keep Studio character and template
    // authoring data intact unless a future explicit editor operation changes it.
    studio: current
      ? requestsCharacterDesign && generatedScene.studio
        ? { ...current.sceneData.studio, ...generatedScene.studio, assetFavorites: current.sceneData.studio?.assetFavorites ?? generatedScene.studio.assetFavorites, templateId: current.sceneData.studio?.templateId, templateName: current.sceneData.studio?.templateName }
        : current.sceneData.studio ?? undefined
      : generatedScene.studio,
    tilemaps: undefined,
  };
  if (sceneCandidate.objects.length > 3000) throw ApiError.unavailable('Generated edit exceeds Bloxer’s 3000-object project limit.');
  if (sceneCandidate.rules.length > 200) throw ApiError.unavailable('Generated edit exceeds Bloxer’s 200-rule project limit.');
  const normalizedScene = normalizeKenneyScene(sceneCandidate as SceneData);
  const scene = sceneSchema.safeParse(normalizedScene);
  const settings = settingsSchema.safeParse(parsed.settings);
  if (!scene.success || !settings.success) {
    throw ApiError.unavailable('Gemini returned a game that does not match the Bloxer engine format. Please retry.');
  }
  if (!current && scene.data.scripts.length) {
    throw ApiError.unavailable('Generated scripts are not accepted. Please retry; Bloxer AI uses validated game logic only.');
  }
  if (!current && scene.data.objects.length > 500) throw ApiError.unavailable('Generated game exceeds the safe scene complexity limit.');
  const ids = new Set(scene.data.objects.map((object) => object.id));
  if (ids.size !== scene.data.objects.length) throw ApiError.unavailable('Generated scene contains duplicate object identifiers.');
  if (scene.data.objects.some((object) => object.visible && (!object.assetId || !kenneyIds.has(object.assetId)))) {
    throw ApiError.unavailable('Every visible object must use an indexed Kenney model.');
  }
  if (scene.data.rules.some((rule) => rule.trigger.objectId && !ids.has(rule.trigger.objectId))) {
    throw ApiError.unavailable('Generated game logic references a missing object.');
  }
  if (scene.data.rules.some((rule) => rule.actions.some((action) => action.objectId && !ids.has(action.objectId)))) {
    throw ApiError.unavailable('Generated game logic targets a missing object.');
  }
  if (!scene.data.objects.some((object) => object.kind === 'spawn' || object.tag === 'spawn')) {
    throw ApiError.unavailable('Generated game is missing a player spawn. Please retry.');
  }
  return {
    title: typeof parsed.title === 'string' ? parsed.title.trim().slice(0, 80) || 'AI Game' : 'AI Game',
    description: typeof parsed.description === 'string' ? parsed.description.slice(0, 2000) : '',
    assistantMessage: typeof parsed.assistantMessage === 'string' ? parsed.assistantMessage.slice(0, 1200) : 'Your game is ready in Studio.',
    developmentPlan: Array.isArray(parsed.developmentPlan)
      ? parsed.developmentPlan.filter((step): step is string => typeof step === 'string').slice(0, 8).map((step) => step.trim().slice(0, 180)).filter(Boolean)
      : [],
    sceneData: scene.data as SceneData,
    settings: settings.data as GameSettingsData,
    usage: typeof parsed === 'object' ? {} : {},
  };
}

export async function generateBloxerGame(input: {
  prompt: string;
  history?: Array<{ role: 'user' | 'model'; text: string }>;
  memory?: ProjectAIMemory;
  current?: { title: string; description: string; sceneData: SceneData; settings: GameSettingsData; editContext?: unknown };
  onProgress?: (stage: 'generating' | 'validating') => void | Promise<void>;
}): Promise<GeneratedBloxerGame> {
  const { GEMINI_API_KEY, GEMINI_MODEL } = getEnv();
  if (!GEMINI_API_KEY) throw ApiError.unavailable('AI Game Builder is not configured. Add GEMINI_API_KEY to backend/.env.');
  const mode = input.current ? 'EDIT the provided existing project. Preserve all unrelated objects and settings. Make only the requested changes.' : 'CREATE a new playable Bloxer project.';
  const currentContext = input.current?.editContext ?? (input.current ? buildProjectAIEditContext({
    title: input.current.title,
    description: input.current.description,
    scene: input.current.sceneData,
    settings: input.current.settings,
    prompt: input.prompt,
  }).context : undefined);
  const studioContext = input.current?.sceneData.studio;
  const catalog = relevantKenneyAssets(input.prompt);
  const userPrompt = `${ENGINE_CAPABILITIES}\n\nKenney catalog for this request. These are real indexed local models; use their exact IDs for all visible objects: ${JSON.stringify(catalog)}\n\nTask: ${mode}\nUser request: ${input.prompt}\n${input.memory ? `Persistent project development memory (factual context; the bounded project context below is authoritative): ${JSON.stringify(input.memory)}` : ''}\n${input.current ? `Bounded current project context: ${JSON.stringify(currentContext)}` : ''}\n${studioContext ? `Existing Studio character and progression design metadata (preserve it, but ensure every visible character uses a Kenney asset): ${JSON.stringify(studioContext)}` : ''}\n\nCreate only a 3D scene. For new games, include a Kenney model for every visible object, including the floor, spawn marker, checkpoints, characters, structures, collectibles, and props. Include at least 12 varied catalog-backed models where the catalog supports the requested theme. Do not use sprite/image URLs, tilemaps, stock assets, or visible primitive geometry. Collision helpers may be invisible. Set assetId to an exact ID from the supplied catalog and use appropriate gameplay kind/tag fields. For edits, preserve object IDs and unrelated rules, replace legacy non-Kenney objects with catalog models, and do not reintroduce 2D data. Keep working gameplay through supported logic rules; do not include script source code. Return only JSON with title, description, assistantMessage, developmentPlan, settings, sceneData. Include a spawn object and ensure the result is playable on mobile.`;
  let lastError: unknown;
  const modelQueue = [...new Set([
    GEMINI_MODEL,
    'gemini-3.5-flash-lite',
    'gemini-3.5-flash',
    'gemini-3.8-flash',
  ])];
  let modelIndex = 0;
  let attempt = 0;
  let retrySameModel = false;
  while (attempt < modelQueue.length * 2) {
    const model = modelQueue[modelIndex];
    attempt += 1;
    await input.onProgress?.('generating');
    try {
      const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': GEMINI_API_KEY },
        signal: AbortSignal.timeout(90_000),
        body: JSON.stringify({
          contents: [
            ...(input.history ?? []).map((message) => ({ role: message.role, parts: [{ text: message.text }] })),
            { role: 'user', parts: [{ text: userPrompt }] },
          ],
          generationConfig: { responseMimeType: 'application/json', temperature: input.current ? 0.35 : 0.7, maxOutputTokens: 20000 },
        }),
      });
      const body = await response.json().catch(() => null) as {
        error?: { message?: string; status?: string };
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; totalTokenCount?: number };
      } | null;
      if (!response.ok) {
        const providerMessage = (body?.error?.message ?? '').replaceAll(GEMINI_API_KEY, '[redacted]').slice(0, 300);
        if (response.status === 429 && !retrySameModel) {
          retrySameModel = true;
          await new Promise((resolve) => setTimeout(resolve, 900));
          continue;
        }
        const modelUnavailable = response.status === 404 && /no longer available/i.test(providerMessage);
        const temporarilyUnavailable = response.status === 503 || response.status >= 500;
        if ((modelUnavailable || temporarilyUnavailable) && modelIndex < modelQueue.length - 1) {
          if (temporarilyUnavailable && !retrySameModel) {
            retrySameModel = true;
            await new Promise((resolve) => setTimeout(resolve, 900));
          } else {
            modelIndex += 1;
            retrySameModel = false;
          }
          continue;
        }
        if (temporarilyUnavailable && !retrySameModel) {
          retrySameModel = true;
          await new Promise((resolve) => setTimeout(resolve, 900));
          continue;
        }
        console.error(`[bloxer] Gemini request failed with HTTP ${response.status}${body?.error?.status ? ` (${body.error.status})` : ''}${providerMessage ? `: ${providerMessage}` : ''}`);
        if (response.status === 429) throw ApiError.tooMany('Gemini is receiving too many requests. Wait a moment and try again.');
        throw ApiError.unavailable(response.status === 404
          ? `Gemini could not find or access model "${model}". Check that GEMINI_MODEL is an available generateContent model for this API key.${providerMessage ? ` Provider response: ${providerMessage}` : ''}`
          : 'Gemini could not generate the game right now.');
      }
      const text = body?.candidates?.[0]?.content?.parts?.map((part) => part.text ?? '').join('');
      if (!text) throw ApiError.unavailable('Gemini returned an empty game definition. Please try again.');
      await input.onProgress?.('validating');
      const result = validateDefinition(extractJson(text), input.current, input.prompt);
      const unsupported: string[] = [];
      if (/moving platform|moving platforms|moving obstacle/i.test(input.prompt)) unsupported.push('Moving platforms are not supported by the current engine, so this project uses static platform layouts.');
      if (/enemy|enemies|zombie|boss fight|combat|attack|battle arena/i.test(input.prompt)) unsupported.push('Combat and autonomous enemy behavior are not implemented in the current runtime; generated enemies are visual scene objects only.');
      if (/health bar|health system|damage|hit points/i.test(input.prompt)) unsupported.push('Health and damage systems are not implemented in the current runtime.');
      if (/shop|upgrade|inventory|tycoon/i.test(input.prompt)) unsupported.push('Interactive shops, upgrades and inventories are not implemented in the current runtime.');
      if (/racing|vehicle|car|kart/i.test(input.prompt)) unsupported.push('Vehicle physics and racing controls are not implemented in the current runtime.');
      if (unsupported.length) result.assistantMessage = `${result.assistantMessage} Engine limitations: ${unsupported.join(' ')}`.slice(0, 1200);
      result.usage = {
        promptTokens: body?.usageMetadata?.promptTokenCount,
        outputTokens: body?.usageMetadata?.candidatesTokenCount,
        totalTokens: body?.usageMetadata?.totalTokenCount,
      };
      return result;
    } catch (error) {
      if (error instanceof ApiError) throw error;
      lastError = error;
      if (error instanceof Error && error.name !== 'TimeoutError' && modelIndex < modelQueue.length - 1) {
        modelIndex += 1;
        retrySameModel = false;
        continue;
      }
    }
  }
  console.error('[bloxer] Gemini generation failed:', lastError instanceof Error ? lastError.name : 'unknown error');
  throw ApiError.unavailable('Gemini did not respond in time. Please try again.');
}
