import { describe, it, expect } from 'vitest';
import { STUDIO_TEMPLATES, makeTemplateScene } from '../../../frontend/src/studio/library';
import { sceneSchema } from '../validators/schemas';
import { getGameplay } from '../../../frontend/src/player/gameplay';
import { KENNEY_ASSETS } from '@bloxer/shared';

describe('playable templates', () => {
  for (const template of STUDIO_TEMPLATES) {
    it(`${template.id} is valid and winnable`, () => {
      const { sceneData } = makeTemplateScene(template);
      const parsed = sceneSchema.safeParse(sceneData);
      if (!parsed.success) console.log(template.id, parsed.error.issues.slice(0, 5));
      expect(parsed.success).toBe(true);
      const assetIds = new Set(KENNEY_ASSETS.map((asset) => asset.id));
      const missing = sceneData.objects.filter((object) => object.assetId && !assetIds.has(object.assetId));
      expect(missing.map((object) => object.assetId), `${template.id} missing assets`).toEqual([]);
      const gameplay = getGameplay(sceneData, template.genre, template.id);
      const enemies = sceneData.objects.filter((o) => o.enemy).length;
      const collectibles = sceneData.objects.filter((o) => o.kind === 'collectible' || o.tag === 'coin' || o.tag === 'key').length;
      const interact = sceneData.objects.filter((o) => o.interact).length;
      const finish = sceneData.objects.filter((o) => o.finish || o.tag === 'finish').length;
      const checkpoints = sceneData.objects.filter((o) => o.kind === 'checkpoint' || o.tag === 'checkpoint').length;
      const winnable = gameplay.objective.kind === 'kills' ? enemies > 0
        : gameplay.objective.kind === 'finish' ? finish + checkpoints > 0
        : gameplay.objective.kind === 'race' ? checkpoints > 0
        : gameplay.objective.kind === 'collect' ? collectibles >= gameplay.objective.target
        : gameplay.objective.kind === 'build' || gameplay.objective.kind === 'tasks' ? interact > 0
        : true;
      expect(winnable, `${template.id} not winnable (${gameplay.objective.kind})`).toBe(true);
    });
  }
});
