import { create } from 'zustand';
import { useEffect } from 'react';

export const THEME_NAMES = ['midnight', 'light', 'amoled', 'ocean', 'purple-haze', 'emerald', 'sunset', 'rose'] as const;
export type BuiltInTheme = (typeof THEME_NAMES)[number];
export type ThemeChoice = BuiltInTheme | 'system';
export interface ThemePreferences { selectedTheme: ThemeChoice; accentColor: string | null }

export const THEME_META: Record<BuiltInTheme, { label: string; accent: string; bg: string; surface: string; text: string }> = {
  midnight: { label: 'Midnight', accent: '#7c5cff', bg: '#07070c', surface: '#0f0f1a', text: '#f8fafc' },
  light: { label: 'Light', accent: '#6842f0', bg: '#f4f5f8', surface: '#ffffff', text: '#171923' },
  amoled: { label: 'AMOLED', accent: '#39a0ff', bg: '#000000', surface: '#080808', text: '#ffffff' },
  ocean: { label: 'Ocean', accent: '#38a8ff', bg: '#071321', surface: '#0c1d31', text: '#f4f9ff' },
  'purple-haze': { label: 'Purple Haze', accent: '#a78bfa', bg: '#100b1d', surface: '#1a122b', text: '#faf7ff' },
  emerald: { label: 'Emerald', accent: '#34d399', bg: '#07140f', surface: '#0c2118', text: '#f2fff8' },
  sunset: { label: 'Sunset', accent: '#fb923c', bg: '#1b100b', surface: '#28180f', text: '#fff8f1' },
  rose: { label: 'Rose', accent: '#f472b6', bg: '#1a0d16', surface: '#281321', text: '#fff5fa' },
};

const STORAGE_KEY = 'bloxer-theme-preferences';
const DEFAULTS: ThemePreferences = { selectedTheme: 'midnight', accentColor: null };
function loadLocal(): ThemePreferences {
  try {
    const data = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Partial<ThemePreferences> | null;
    return data && (data.selectedTheme === 'system' || THEME_NAMES.includes(data.selectedTheme as BuiltInTheme))
      ? { selectedTheme: data.selectedTheme!, accentColor: typeof data.accentColor === 'string' && /^#[0-9a-f]{6}$/i.test(data.accentColor) ? data.accentColor : null }
      : DEFAULTS;
  } catch { return DEFAULTS; }
}

interface ThemeState extends ThemePreferences {
  setPreferences: (preferences: ThemePreferences) => void;
  reset: () => void;
}
export const useThemeStore = create<ThemeState>((set) => ({
  ...loadLocal(),
  setPreferences: (preferences) => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(preferences));
    set(preferences);
  },
  reset: () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(DEFAULTS));
    set(DEFAULTS);
  },
}));

function rgb(hex: string) { const value = hex.replace('#', ''); return `${parseInt(value.slice(0, 2), 16)} ${parseInt(value.slice(2, 4), 16)} ${parseInt(value.slice(4, 6), 16)}`; }
function useDarkText(hex: string) {
  const channels = [0, 2, 4].map((index) => parseInt(hex.slice(index + 1, index + 3), 16) / 255).map((value) => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4);
  return channels[0] * .2126 + channels[1] * .7152 + channels[2] * .0722 > .42;
}
function mix(hex: string, target: string, amount: number) {
  const a = hex.replace('#', ''); const b = target.replace('#', '');
  const out = [0, 2, 4].map((index) => Math.round(parseInt(a.slice(index, index + 2), 16) * (1 - amount) + parseInt(b.slice(index, index + 2), 16) * amount));
  return `#${out.map((channel) => channel.toString(16).padStart(2, '0')).join('')}`;
}
function shades(accent: string) {
  const values: Record<string, string> = { '50': mix(accent, '#ffffff', .92), '100': mix(accent, '#ffffff', .82), '200': mix(accent, '#ffffff', .65), '300': mix(accent, '#ffffff', .42), '400': mix(accent, '#ffffff', .2), '500': accent, '600': mix(accent, '#000000', .15), '700': mix(accent, '#000000', .3), '800': mix(accent, '#000000', .45), '900': mix(accent, '#000000', .6) };
  return values;
}

export function applyTheme(preferences: ThemePreferences) {
  let choice: BuiltInTheme = preferences.selectedTheme === 'system'
    ? (window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'midnight')
    : preferences.selectedTheme;
  const meta = THEME_META[choice];
  const root = document.documentElement;
  root.dataset.theme = choice;
  root.style.colorScheme = choice === 'light' ? 'light' : 'dark';
  const bg = rgb(meta.bg); const surface = rgb(meta.surface); const accent = preferences.accentColor ?? meta.accent;
  root.style.setProperty('--app-text', rgb(meta.text));
  root.style.setProperty('--accent-contrast', useDarkText(accent) ? '#10131a' : '#ffffff');
  const palettes: Record<string, string> = {
    '950': bg, '900': surface, '850': surface,
    '800': rgb(mix(meta.surface, meta.text, choice === 'light' ? .05 : .07)),
    '750': rgb(mix(meta.surface, meta.text, choice === 'light' ? .1 : .12)),
    '700': rgb(mix(meta.surface, meta.text, choice === 'light' ? .16 : .18)),
    '600': rgb(mix(meta.surface, meta.text, choice === 'light' ? .25 : .28)),
    '500': rgb(mix(meta.surface, meta.text, choice === 'light' ? .4 : .42)),
  };
  Object.entries(palettes).forEach(([level, value]) => root.style.setProperty(`--ink-${level}`, value));
  Object.entries(shades(accent)).forEach(([level, value]) => root.style.setProperty(`--accent-${level}`, rgb(value)));
}

export function useThemeApplier() {
  const selectedTheme = useThemeStore((state) => state.selectedTheme);
  const accentColor = useThemeStore((state) => state.accentColor);
  useEffect(() => {
    const preferences = { selectedTheme, accentColor };
    applyTheme(preferences);
    if (selectedTheme !== 'system') return;
    const media = window.matchMedia('(prefers-color-scheme: light)');
    const change = () => applyTheme(preferences);
    media.addEventListener?.('change', change);
    return () => media.removeEventListener?.('change', change);
  }, [selectedTheme, accentColor]);
}

if (typeof document !== 'undefined') applyTheme(loadLocal());
