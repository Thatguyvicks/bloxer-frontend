import { STOCK_ASSETS } from '@bloxer/shared';
import type { GameSettingsData, SceneData } from '@bloxer/shared';
import { sceneSchema, settingsSchema } from '../validators/schemas.js';
import { getEnv } from '../config/env.js';
import { ApiError } from '../utils/http.js';

export interface GeneratedBloxerGame {
  title: string;
  description: string;
  sceneData: SceneData;
  settings: GameSettingsData;
  assistantMessage: string;
  usage: { promptTokens?: number; outputTokens?: number; totalTokens?: number };
}

const ENGINE_CAPABILITIES = `Bloxer supports only its existing scene format. SceneData has version, objects, spawn, world, rules and scripts. Objects are box, sphere, cylinder, cone, plane, torus, spawn, collectible, door, light, water, terrain, model, npc and checkpoint. Object fields: id, name, kind, position/rotation/scale (x,y,z), color (#rrggbb), material (plastic,wood,metal,glass,stone,concrete,grass,fabric,neon), transparency, visible, physics (static,dynamic,none), collidable, optional assetId/tag/points/intensity. A scene object tagged hazard is checked server-side as a contact hazard and respawns the player at their last checkpoint. Checkpoint objects update the player respawn point. World fields: gravity, jumpVelocity, walkSpeed, ambientLight, sunLight, sunPosition, skyColor, fogColor, fogNear/fogFar, showGrid, mobileControls, maxPlayers, roundSeconds. Rules support triggers touch, enter_area, collect, checkpoint, timer, player_join, round_start and actions add_score, give_coins, open_door, teleport, play_sound, show_message, set_visible, end_round. Do not invent scripts, components, object fields, network features, moving-platform behavior or physics that the engine does not implement. Use static geometry and supported rules as compatible alternatives. Mobile uses built-in joystick, jump and interact controls. Multiplayer is server hosted up to world.maxPlayers; rules must use supported server-side triggers/actions.`;

const allowedAssets = STOCK_ASSETS.map((asset) => ({
  id: asset.id,
  name: asset.name,
  type: asset.type,
  kind: asset.kind,
  description: asset.description,
}));

function extractJson(text: string): unknown {
  const trimmed = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  try {
    return JSON.parse(trimmed);
  } catch {
    throw ApiError.unavailable('Gemini returned an invalid game definition. Please try a more specific prompt.');
  }
}

function validateDefinition(input: unknown): GeneratedBloxerGame {
  const parsed = input as Record<string, unknown> | null;
  if (!parsed || typeof parsed !== 'object') throw ApiError.unavailable('Gemini returned an invalid game definition.');
  const scene = sceneSchema.safeParse(parsed.sceneData);
  const settings = settingsSchema.safeParse(parsed.settings);
  if (!scene.success || !settings.success) {
    throw ApiError.unavailable('Gemini returned a game that does not match the Bloxer engine format. Please retry.');
  }
  if (scene.data.scripts.length) {
    throw ApiError.unavailable('Generated scripts are not accepted. Please retry; Bloxer AI uses validated game logic only.');
  }
  if (scene.data.objects.length > 500) throw ApiError.unavailable('Generated game exceeds the safe scene complexity limit.');
  const ids = new Set(scene.data.objects.map((object) => object.id));
  if (ids.size !== scene.data.objects.length) throw ApiError.unavailable('Generated scene contains duplicate object identifiers.');
  const stockIds = new Set(STOCK_ASSETS.map((asset) => asset.id));
  if (scene.data.objects.some((object) => object.assetId && !stockIds.has(object.assetId))) {
    throw ApiError.unavailable('Generated scene references an unavailable Bloxer asset.');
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
    sceneData: scene.data as SceneData,
    settings: settings.data as GameSettingsData,
    usage: typeof parsed === 'object' ? {} : {},
  };
}

export async function generateBloxerGame(input: {
  prompt: string;
  history?: Array<{ role: 'user' | 'model'; text: string }>;
  current?: { title: string; description: string; sceneData: SceneData; settings: GameSettingsData };
}): Promise<GeneratedBloxerGame> {
  const { GEMINI_API_KEY, GEMINI_MODEL } = getEnv();
  if (!GEMINI_API_KEY) throw ApiError.unavailable('AI Game Builder is not configured. Add GEMINI_API_KEY to backend/.env.');
  const mode = input.current ? 'EDIT the provided existing project. Preserve all unrelated objects and settings. Make only the requested changes.' : 'CREATE a new playable Bloxer project.';
  const userPrompt = `${ENGINE_CAPABILITIES}\n\nAvailable stock assets (use only these exact IDs): ${JSON.stringify(allowedAssets)}\n\nTask: ${mode}\nUser request: ${input.prompt}\n${input.current ? `Current project JSON: ${JSON.stringify(input.current)}` : ''}\n\nReturn ONLY one JSON object with keys title, description, assistantMessage, settings, sceneData. settings must match Bloxer GameSettingsData. sceneData must exactly match the engine SceneData schema. Include a spawn object and keep scene to at most 250 objects. Generate no code or scripts. Prefer procedural primitives and supported logic rules. Ensure the result is a playable level with a clear objective and mobile-friendly scale.`;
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
      const result = validateDefinition(extractJson(text));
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
