import { create } from 'zustand';
import { useEffect } from 'react';

/**
 * Bloxer's identity is monochrome: black, white and shades of grey. Themes
 * only change contrast, never hue, so the platform keeps one clear look.
 */
export const THEME_NAMES = ['midnight', 'graphite', 'light', 'amoled'] as const;
export type BuiltInTheme = (typeof THEME_NAMES)[number];
export type ThemeChoice = BuiltInTheme | 'system';
export interface ThemePreferences { selectedTheme: ThemeChoice; accentColor: string | null }

export const THEME_META: Record<BuiltInTheme, { label: string; accent: string; bg: string; surface: string; text: string }> = {
  midnight: { label: 'Dark', accent: '#ffffff', bg: '#0a0a0a', surface: '#151515', text: '#f6f6f6' },
  graphite: { label: 'Graphite', accent: '#d4d4d4', bg: '#101010', surface: '#1c1c1c', text: '#ededed' },
  light: { label: 'Light', accent: '#000000', bg: '#f4f4f4', surface: '#ffffff', text: '#0b0b0b' },
  amoled: { label: 'Black', accent: '#ffffff', bg: '#000000', surface: '#070707', text: '#ffffff' },
};

/** Themes shipped by earlier versions; mapped to the nearest monochrome twin. */
const LEGACY_THEMES: Record<string, BuiltInTheme> = {
  midnight: 'midnight',
  graphite: 'graphite',
  cobalt: 'midnight',
  light: 'light',
  amoled: 'amoled',
  ocean: 'midnight',
  'purple-haze': 'midnight',
  emerald: 'midnight',
  sunset: 'graphite',
  rose: 'graphite',
};

const STORAGE_KEY = 'bloxer-theme-preferences';
const DEFAULTS: ThemePreferences = { selectedTheme: 'midnight', accentColor: null };

function loadLocal(): ThemePreferences {
  try {
    const data = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Partial<ThemePreferences> | null;
    if (!data) return DEFAULTS;
    if (data.selectedTheme === 'system') {
      return { selectedTheme: 'system', accentColor: null };
    }
    const mapped = data.selectedTheme ? LEGACY_THEMES[data.selectedTheme] : undefined;
    return {
      selectedTheme: mapped ?? DEFAULTS.selectedTheme,
      accentColor: typeof data.accentColor === 'string' && /^#[0-9a-f]{6}$/i.test(data.accentColor) ? data.accentColor : null,
    };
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
function shades(accent: string, lightSurface = false) {
  // On dark surfaces the lower numbers are lighter tints so accent text stays
  // readable; on light surfaces that relationship flips. Without this, a black
  // accent on a white theme produced near-white text.
  const lightTarget = lightSurface ? '#000000' : '#ffffff';
  const darkTarget = lightSurface ? '#ffffff' : '#000000';
  const values: Record<string, string> = {
    '50': mix(accent, lightTarget, .92),
    '100': mix(accent, lightTarget, .82),
    '200': mix(accent, lightTarget, .65),
    '300': mix(accent, lightTarget, .42),
    '400': mix(accent, lightTarget, .2),
    '500': accent,
    '600': mix(accent, darkTarget, .15),
    '700': mix(accent, darkTarget, .3),
    '800': mix(accent, darkTarget, .45),
    '900': mix(accent, darkTarget, .6),
  };
  return values;
}

export function applyTheme(preferences: ThemePreferences) {
  const choice: BuiltInTheme = preferences.selectedTheme === 'system'
    ? (window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'midnight')
    : preferences.selectedTheme;
  const meta = THEME_META[choice] ?? THEME_META.midnight;
  const root = document.documentElement;
  root.dataset.theme = choice;
  root.style.colorScheme = choice === 'light' ? 'light' : 'dark';
  const bg = rgb(meta.bg); const surface = rgb(meta.surface); const accent = preferences.accentColor ?? meta.accent;
  root.style.setProperty('--app-text', rgb(meta.text));
  root.style.setProperty('--accent-contrast', useDarkText(accent) ? '#101010' : '#ffffff');
  const palettes: Record<string, string> = {
    '950': bg, '900': surface, '850': surface,
    '800': rgb(mix(meta.surface, meta.text, choice === 'light' ? .05 : .07)),
    '750': rgb(mix(meta.surface, meta.text, choice === 'light' ? .1 : .12)),
    '700': rgb(mix(meta.surface, meta.text, choice === 'light' ? .16 : .18)),
    '600': rgb(mix(meta.surface, meta.text, choice === 'light' ? .25 : .28)),
    '500': rgb(mix(meta.surface, meta.text, choice === 'light' ? .4 : .42)),
  };
  Object.entries(palettes).forEach(([level, value]) => root.style.setProperty(`--ink-${level}`, value));
  Object.entries(shades(accent, choice === 'light')).forEach(([level, value]) => root.style.setProperty(`--accent-${level}`, rgb(value)));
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
