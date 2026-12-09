import { openDB } from 'idb';
import type { GameSettingsData, SceneData } from '@bloxer/shared';

export interface StudioDraft {
  projectId: string;
  updatedAt: number;
  baseVersion: number;
  baseLastSavedAt?: string;
  requiresExplicitSave?: boolean;
  title: string;
  description: string;
  thumbnail?: string;
  scene: SceneData;
  settings: GameSettingsData;
}

interface StudioDraftDB {
  drafts: StudioDraft;
}

let database: ReturnType<typeof openDB<StudioDraftDB>> | null = null;

function getDatabase() {
  if (!database) {
    database = openDB<StudioDraftDB>('bloxer-studio-drafts', 1, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('drafts')) db.createObjectStore('drafts', { keyPath: 'projectId' });
      },
    });
  }
  return database;
}

export async function saveStudioDraft(draft: StudioDraft): Promise<void> {
  await (await getDatabase()).put('drafts', draft);
}

export async function getStudioDraft(projectId: string): Promise<StudioDraft | undefined> {
  return (await getDatabase()).get('drafts', projectId);
}

export async function deleteStudioDraft(projectId: string): Promise<void> {
  await (await getDatabase()).delete('drafts', projectId);
}
