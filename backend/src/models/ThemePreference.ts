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
  selectedTheme: { type: String, enum: ['system', 'midnight', 'light', 'amoled', 'ocean', 'purple-haze', 'emerald', 'sunset', 'rose'], default: 'midnight' },
  accentColor: { type: String, match: /^#[0-9a-fA-F]{6}$/ },
  appearanceMode: { type: String, enum: ['system', 'manual'], default: 'manual' },
}, { timestamps: true });
export const ThemePreference = model<IThemePreference>('ThemePreference', schema);
