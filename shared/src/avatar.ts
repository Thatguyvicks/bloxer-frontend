export interface AvatarConfig {
  rig: 'bloxer-mini-v1';
  characterAssetId: string;
  skinColor: string;
  outfitColor: string;
  accessories?: AvatarAccessory[];
}

export type AvatarAccessorySlot = 'eyewear' | 'face' | 'back';
export interface AvatarAccessory {
  listingId: string;
  slot: AvatarAccessorySlot;
  assetUrl: string;
}

export const EMOTE_IDS = ['wave', 'dance', 'laugh', 'clap', 'cheer', 'sit', 'point', 'celebrate', 'greet', 'victory'] as const;
export type EmoteId = typeof EMOTE_IDS[number];
export const DEFAULT_EQUIPPED_EMOTES: EmoteId[] = ['wave', 'dance', 'cheer', 'clap'];
export const EMOTE_LABELS: Record<EmoteId, string> = {
  wave: 'Wave', dance: 'Dance', laugh: 'Laugh', clap: 'Clap', cheer: 'Cheer',
  sit: 'Sit', point: 'Point', celebrate: 'Celebrate', greet: 'Greet', victory: 'Victory',
};

export const DEFAULT_AVATAR_CONFIG: AvatarConfig = {
  rig: 'bloxer-mini-v1',
  characterAssetId: 'kenney:kenney-mini-characters:character-male-a',
  skinColor: '#d89a70',
  outfitColor: '#2563eb',
};

export const AVATAR_SKIN_TONES = ['#f5d0b5', '#e8b48b', '#d89a70', '#a96f4f', '#704631'] as const;
export const AVATAR_OUTFIT_COLORS = ['#2563eb', '#dc2626', '#16a34a', '#9333ea', '#f59e0b', '#111827', '#f8fafc'] as const;
