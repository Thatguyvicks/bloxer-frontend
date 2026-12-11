import { Schema, model, type Types } from 'mongoose';

export interface IThemePreference {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  selectedTheme: string;
  accentColor?: string | null;
  appearanceMode: 'system' | 'manual';
  updatedAt: Date;
}
const schema = new Schema<IThemePreference>({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true, index: true },
  // Legacy theme names are kept so existing accounts can still be loaded; the
  // frontend maps them to the current monochrome themes.
  selectedTheme: { type: String, enum: ['system', 'midnight', 'graphite', 'light', 'amoled', 'ocean', 'purple-haze', 'emerald', 'sunset', 'rose'], default: 'midnight' },
  accentColor: { type: String, match: /^#[0-9a-fA-F]{6}$/ },
  appearanceMode: { type: String, enum: ['system', 'manual'], default: 'manual' },
}, { timestamps: true });
export const ThemePreference = model<IThemePreference>('ThemePreference', schema);
